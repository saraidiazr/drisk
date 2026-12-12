// Shared helpers for dRisk's serverless functions (files starting with "_" are not routes on Vercel).
// Privacy: request bodies are never logged or stored. Only anonymized text should ever reach these
// functions; the browser refuses to send anything that hasn't passed verification.
import { createHash, timingSafeEqual } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";

export const MODEL = "claude-opus-5-5";
export const LIMITS = { bodyBytes: 1_500_000, docChars: 400_000, checklistItems: 80, fieldChars: 2_000, checklistChars: 120_000 };
export const LANGUAGES = { en: "English", ca: "Catalan (català)", es: "Spanish (castellano)" };

export class HttpError extends Error {
  constructor(status, code, extra = {}) { super(code); this.status = status; this.code = code; this.extra = extra; }
}

export const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

/** Reads and size-limits the JSON body, then checks the access code (constant-time). */
export async function readRequest(request, env = process.env) {
  if (request.method !== "POST") throw new HttpError(405, "method");
  const raw = await request.text();
  if (raw.length > LIMITS.bodyBytes) throw new HttpError(413, "too_large");
  let body;
  try { body = JSON.parse(raw); } catch { throw new HttpError(400, "bad_json"); }
  const expected = env.DRISK_ACCESS_CODE;
  if (!expected || !env.ANTHROPIC_API_KEY) throw new HttpError(503, "not_configured");
  const digest = (s) => createHash("sha256").update(String(s ?? "")).digest();
  if (!timingSafeEqual(digest(body.code), digest(expected))) throw new HttpError(401, "bad_code");
  return body;
}

let defaultClient;
export function anthropicClient(env = process.env) {
  defaultClient ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 280_000, maxRetries: 1 });
  return defaultClient;
}

/**
 * One Claude call that must answer with JSON matching `schema`. Uses server-side fallback to another
 * model if Opus declines for policy reasons, and turns refusals / truncation into clear errors.
 */
export async function askClaude(client, { system, user, schema, maxTokens = 16_000 }) {
  let message;
  try {
    message = await client.beta.messages.create({
      model: MODEL,
      max_tokens: maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "high", format: { type: "json_schema", schema } },
      system,
      messages: [{ role: "user", content: user }],
    });
  } catch (e) {
    // Log only the kind of failure, never request content.
    console.error("claude_error", e?.status ?? "", e?.name ?? "");
    if (e?.status === 429) throw new HttpError(429, "rate_limited");
    if (e?.status === 401 || e?.status === 403) throw new HttpError(502, "upstream_auth");
    throw new HttpError(502, "upstream");
  }
  if (message.stop_reason === "refusal") throw new HttpError(422, "refused", { category: message.stop_details?.category ?? null });
  if (message.stop_reason === "max_tokens") throw new HttpError(422, "too_long");
  const text = message.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  try {
    return { data: JSON.parse(text), model: message.model, usage: message.usage };
  } catch {
    throw new HttpError(502, "bad_answer");
  }
}

const clip = (s, n = LIMITS.fieldChars) => String(s ?? "").slice(0, n);
export const cleanText = clip;

/** Wraps a handler so every failure becomes a small JSON error. */
export function endpoint(fn) {
  return async (request, deps = {}) => {
    try {
      return json(200, await fn(request, deps));
    } catch (e) {
      if (e instanceof HttpError) return json(e.status, { error: e.code, ...e.extra });
      console.error("internal_error", e?.name ?? "");
      return json(500, { error: "internal" });
    }
  };
}
