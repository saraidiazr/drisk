// Checklist cross-check (browser side): read the checklist, turn Claude's findings into traffic lights
// with a fixed rule, and verify every quote against the anonymized text. No MuPDF here.
import { parseRows } from "./csv.js";

export const SEVERITIES = ["mandatory", "important", "optional"];
export const FINDINGS = ["satisfied", "violated", "partial", "not_found"];
const SEVERITY_ALIASES = {
  mandatory: "mandatory", obligatorio: "mandatory", obligatori: "mandatory", obligatoria: "mandatory",
  important: "important", importante: "important",
  optional: "optional", opcional: "optional",
};
const COLUMNS = ["id", "category", "requirement", "how_to_check", "severity"];

/**
 * id;category;requirement;how_to_check;severity — header row optional, '#' = comment.
 * Returns { items, errors } (errors: [{ row, code, value }]).
 */
export function parseChecklist(text) {
  const items = [];
  const errors = [];
  const seen = new Set();
  parseRows(text).forEach((row, i) => {
    const cells = row.map((c) => c.trim());
    if (!cells.some(Boolean) || cells[0].startsWith("#")) return;
    if (i === 0 && cells[0].toLowerCase() === "id") return;
    const [id, category, requirement, how, sev] = cells;
    const severity = SEVERITY_ALIASES[(sev || "").toLowerCase()];
    if (!id || !requirement) return errors.push({ row: i + 1, code: "missing", value: id || "" });
    if (!severity) return errors.push({ row: i + 1, code: "severity", value: sev || "" });
    if (seen.has(id)) return errors.push({ row: i + 1, code: "duplicate", value: id });
    seen.add(id);
    items.push({ id, category: category || "", requirement, how_to_check: how || "", severity });
  });
  return { items, errors };
}

/** Claude reports the finding; this fixed rule decides the colour. */
const RULE = {
  satisfied: { mandatory: "green", important: "green", optional: "green" },
  violated: { mandatory: "red", important: "red", optional: "yellow" },
  partial: { mandatory: "yellow", important: "yellow", optional: "yellow" },
  not_found: { mandatory: "red", important: "yellow", optional: "yellow" },
};
export const colourFor = (finding, severity) => RULE[finding]?.[severity] ?? "yellow";

/** Whitespace-insensitive, typographic-quote-insensitive form, with an index back to the original. */
function squashed(s) {
  const out = [];
  const map = [];
  let space = false;
  for (let i = 0; i < s.length; i++) {
    let c = s[i];
    if (/\s/.test(c)) { if (!space && out.length) { out.push(" "); map.push(i); } space = true; continue; }
    space = false;
    if ("«»“”„\"".includes(c)) c = '"';
    else if ("‘’'".includes(c)) c = "'";
    out.push(c.toLowerCase());
    map.push(i);
  }
  return { text: out.join(""), map };
}

/**
 * Find the quote in the anonymized pages. Tries the page Claude gave first, then every page.
 * Returns { page, start, end } (offsets in that page's text) or null.
 */
export function locateQuote(quote, pages, page) {
  const q = squashed(quote || "").text.trim();
  if (q.length < 3) return null;
  const order = [...pages].sort((a, b) => (b.page === page) - (a.page === page));
  for (const p of order) {
    const s = squashed(p.text);
    const at = s.text.indexOf(q);
    if (at >= 0) return { page: p.page, start: s.map[at], end: s.map[at + q.length - 1] + 1 };
  }
  return null;
}

/**
 * Combine checklist + Claude findings + quote verification into the report rows.
 * A finding whose quote can't be found in the text is downgraded to yellow ("quote_unverified"),
 * except "not_found", which needs no quote.
 */
export function evaluate(items, findings, pages) {
  const byId = new Map((findings || []).map((f) => [f.id, f]));
  const rows = items.map((item) => {
    const f = byId.get(item.id);
    if (!f || !FINDINGS.includes(f.finding)) {
      return { ...item, finding: "not_assessed", colour: "yellow", reason: "", quote: "", location: null, flags: ["not_assessed"] };
    }
    const flags = [];
    let colour = colourFor(f.finding, item.severity);
    let location = null;
    if (f.exact_quote && f.exact_quote.trim()) {
      location = locateQuote(f.exact_quote, pages, f.page);
      if (!location) flags.push("quote_unverified");
    } else if (f.finding !== "not_found") {
      flags.push("quote_missing");
    }
    if (flags.length && f.finding !== "not_found" && colour === "green") colour = "yellow";
    return { ...item, finding: f.finding, colour, reason: f.reason || "", quote: f.exact_quote || "", location, flags };
  });
  return { rows, overall: overallColour(rows), counts: countColours(rows) };
}

export function overallColour(rows) {
  if (rows.some((r) => r.colour === "red")) return "red";
  if (rows.some((r) => r.colour === "yellow")) return "yellow";
  return "green";
}

export function countColours(rows) {
  const c = { red: 0, yellow: 0, green: 0 };
  for (const r of rows) c[r.colour]++;
  return c;
}
