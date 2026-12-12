// Checklist logic and the serverless functions, with a SIMULATED Claude (no network, no cost).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { colourFor, evaluate, locateQuote, overallColour, parseChecklist } from "../src/checklist.js";
import { decodeCsv } from "../src/csv.js";
import { handle as checkHandler, FINDING_SCHEMA } from "../api/check.js";
import { handle as extractHandler } from "../api/extract-checklist.js";

const root = new URL("../", import.meta.url);
const CHECKLIST = parseChecklist(decodeCsv(fs.readFileSync(new URL("sample/tst_checklist-compraventa.csv", root))));
const ENV = { ANTHROPIC_API_KEY: "test-key-not-real", DRISK_ACCESS_CODE: "pilot-code" };
const PAGES = [
  { page: 1, text: "De una parte, DOÑA [SELLER_1], mayor de edad,\ncon DNI n.º [DNI_1], vende la finca." },
  { page: 2, text: "El precio total es de 385.000,00 €.\nLa escritura se otorgará antes del 15 de marzo de 2027." },
];

/** A fake Anthropic client: records the request and answers with `reply` (or a function of the request). */
function fakeClient(reply, extra = {}) {
  const calls = [];
  return {
    calls,
    beta: { messages: { create: async (req) => {
      calls.push(req);
      const data = typeof reply === "function" ? reply(req) : reply;
      return { model: "claude-opus-5-5", stop_reason: "end_turn", stop_details: null,
               content: [{ type: "text", text: JSON.stringify(data) }], usage: {}, ...extra };
    } } },
  };
}
const post = (body) => new Request("http://localhost/api/check", { method: "POST", body: JSON.stringify(body) });

test("sample checklist parses: 22 items, severities normalized", () => {
  assert.deepEqual(CHECKLIST.errors, []);
  assert.equal(CHECKLIST.items.length, 22);
  assert.deepEqual(CHECKLIST.items[0], { id: "P01", category: "Partes", requirement: "Identificación de la parte vendedora",
    how_to_check: "Constan el nombre completo y el DNI/NIE de cada persona vendedora", severity: "mandatory" });
  const r = parseChecklist("x1;Cat;Req;How;obligatorio\nx1;Cat;Dup;How;optional\nx2;Cat;Req2;How;whatever\n;Cat;;How;optional\n");
  assert.deepEqual(r.items.map((i) => [i.id, i.severity]), [["x1", "mandatory"]]);
  assert.deepEqual(r.errors.map((e) => e.code), ["duplicate", "severity", "missing"]);
});

test("traffic-light rule", () => {
  assert.equal(colourFor("satisfied", "mandatory"), "green");
  assert.equal(colourFor("violated", "important"), "red");
  assert.equal(colourFor("violated", "optional"), "yellow");
  assert.equal(colourFor("partial", "mandatory"), "yellow");
  assert.equal(colourFor("not_found", "mandatory"), "red");
  assert.equal(colourFor("not_found", "important"), "yellow");
  assert.equal(overallColour([{ colour: "green" }, { colour: "yellow" }]), "yellow");
  assert.equal(overallColour([{ colour: "green" }, { colour: "red" }, { colour: "yellow" }]), "red");
  assert.equal(overallColour([{ colour: "green" }]), "green");
});

test("quotes are verified against the anonymized text (whitespace and quote marks don't matter)", () => {
  const loc = locateQuote("DOÑA [SELLER_1], mayor de edad, con DNI n.º [DNI_1]", PAGES, 1);
  assert.equal(loc.page, 1);
  assert.equal(PAGES[0].text.slice(loc.start, loc.end), "DOÑA [SELLER_1], mayor de edad,\ncon DNI n.º [DNI_1]");   // highlight span
  assert.equal(locateQuote("precio total es de 385.000,00 €", PAGES, 1).page, 2);   // wrong page from Claude: found anyway
  assert.equal(locateQuote("DOÑA María Fernández", PAGES, 1), null);                  // invented or de-anonymized text
  const items = [
    { id: "A", severity: "mandatory" }, { id: "B", severity: "mandatory" }, { id: "C", severity: "important" }, { id: "D", severity: "mandatory" },
  ];
  const r = evaluate(items, [
    { id: "A", finding: "satisfied", reason: "ok", exact_quote: "El precio total es de 385.000,00 €.", page: 2 },
    { id: "B", finding: "satisfied", reason: "?", exact_quote: "a quote that is not in the text", page: 1 },
    { id: "C", finding: "not_found", reason: "", exact_quote: "", page: 0 },
  ], PAGES);
  assert.deepEqual(r.rows.map((x) => [x.id, x.colour, x.flags.join()]),
    [["A", "green", ""], ["B", "yellow", "quote_unverified"], ["C", "yellow", ""], ["D", "yellow", "not_assessed"]]);
  assert.equal(r.overall, "yellow");
  assert.deepEqual(r.counts, { red: 0, yellow: 3, green: 1 });
});

test("/api/check: access code, validation, request shape, answer filtering", async () => {
  const client = fakeClient({ findings: [
    { id: "P01", finding: "satisfied", reason: "Consta.", exact_quote: "DOÑA [SELLER_1]", page: 1 },
    { id: "ZZZ", finding: "violated", reason: "not in checklist", exact_quote: "", page: 0 },
  ] });
  const deps = { env: ENV, client };
  const body = { code: "pilot-code", lang: "es", checklist: CHECKLIST.items, pages: PAGES };

  assert.equal((await checkHandler(post({ ...body, code: "wrong" }), deps)).status, 401);
  assert.equal((await checkHandler(post({ ...body, checklist: [] }), deps)).status, 400);
  assert.equal((await checkHandler(post(body), { env: { DRISK_ACCESS_CODE: "x" }, client })).status, 503);
  assert.equal(client.calls.length, 0, "no Claude call before the checks pass");

  const res = await checkHandler(post(body), deps);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const out = await res.json();
  assert.deepEqual(out.findings.map((f) => f.id), ["P01"]);   // unknown ids dropped
  const req = client.calls[0];
  assert.equal(req.model, "claude-opus-5-5");
  assert.equal(req.fallbacks, "default");
  assert.deepEqual(req.output_config.format, { type: "json_schema", schema: FINDING_SCHEMA });
  assert.match(req.system, /Spanish/);
  assert.ok(!JSON.stringify(req).includes("pilot-code"), "the access code is never sent to Claude");
  assert.match(req.messages[0].content[1].text, /<page number="2">/);
});

test("/api/check: refusals, truncation and upstream errors become clear codes", async () => {
  const body = { code: "pilot-code", lang: "en", checklist: CHECKLIST.items.slice(0, 2), pages: PAGES };
  let res = await checkHandler(post(body), { env: ENV, client: fakeClient({}, { stop_reason: "refusal", stop_details: { category: "cyber" } }) });
  assert.deepEqual([res.status, await res.json()], [422, { error: "refused", category: "cyber" }]);
  res = await checkHandler(post(body), { env: ENV, client: fakeClient({}, { stop_reason: "max_tokens" }) });
  assert.deepEqual([res.status, (await res.json()).error], [422, "too_long"]);
  const failing = { beta: { messages: { create: async () => { const e = new Error("x"); e.status = 529; throw e; } } } };
  res = await checkHandler(post(body), { env: ENV, client: failing });
  assert.deepEqual([res.status, (await res.json()).error], [502, "upstream"]);
});

test("/api/extract-checklist returns reviewed-ready items", async () => {
  const client = fakeClient({ items: [{ id: "1.1", category: "Partes", requirement: "Vendedor identificado", how_to_check: "Nombre y DNI", severity: "mandatory" }] });
  const res = await extractHandler(new Request("http://localhost/api/extract-checklist", { method: "POST",
    body: JSON.stringify({ code: "pilot-code", lang: "ca", pages: [{ page: 1, text: "1.1 Vendedor identificado (obligatorio)" }] }) }), { env: ENV, client });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).items[0].severity, "mandatory");
  assert.match(client.calls[0].system, /Catalan/);
});
