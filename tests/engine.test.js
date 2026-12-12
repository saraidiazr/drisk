// Engine tests (Node): parity with Anonimizator's Python engine on the fictional sample, redaction,
// cleanup and verification. Run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as mupdf from "mupdf";
import * as E from "../src/engine.js";
import { decodeCsv, parseTermsCsv } from "../src/csv.js";

const root = new URL("../", import.meta.url);
const SAMPLE = fs.readFileSync(new URL("sample/tst_contract-to-anonimizate.pdf", root));
const CSV = parseTermsCsv(decodeCsv(fs.readFileSync(new URL("sample/tst_words-to-anonimizate.csv", root))));
// Produced by Anonimizator's redactor.py on the same sample + CSV + all presets.
const REF = JSON.parse(fs.readFileSync(new URL("tests/fixtures/python-reference.json", root)));

function scanSample(data = SAMPLE, password) {
  const doc = E.openPdf(data, password);
  const scan = E.scanDoc(doc, E.buildRules(CSV.terms, CSV.regexes, Object.keys(E.PRESETS)));
  doc.destroy();
  const groups = E.groupMatches(scan.matches);
  return { scan, groups, phs: E.defaultPlaceholders(groups) };
}

const textOf = (data) => E.pagesText(data).map((p) => p.text).join("\n");

test("same matches and placeholders as the Python engine", () => {
  const { scan, groups, phs } = scanSample();
  assert.equal(scan.matches.length, 85);
  assert.deepEqual([...groups.keys()].sort(), Object.keys(REF).sort());
  for (const [k, ref] of Object.entries(REF)) {
    assert.equal(groups.get(k).length, ref.count, `count of ${ref.text}`);
    assert.equal(phs.get(k), ref.placeholder, `placeholder of ${ref.text}`);
    const first = groups.get(k).slice().sort((a, b) => a.page - b.page || a.rects[0][1] - b.rects[0][1])[0].rects[0];
    first.forEach((v, i) => assert.ok(Math.abs(v - ref.rects[0][i]) < 0.5, `box of ${ref.text}`));
  }
});

for (const style of ["box", "label", "placeholder"]) {
  test(`redacts and verifies (${style})`, () => {
    const { scan, phs } = scanSample();
    const out = E.redact(SAMPLE, scan.matches, { style, label: "[REDACTED]", placeholders: phs });
    const rep = E.verify(out, scan.matches.map((m) => m.text));
    assert.ok(rep.ok, JSON.stringify(rep));
    const text = textOf(out);
    if (style === "placeholder") for (const p of ["[SELLER_1]", "[BUYER_2]", "[DNI_1]", "[IBAN_1]", "[REGISTRY_NO]", "[AGENCY]"]) assert.ok(text.includes(p), p);
    if (style === "label") assert.ok(text.includes("[REDACTED]"));
    if (style === "box") assert.ok(!text.includes("["));
  });
}

test("placeholders are upright and inside their box on rotated pages", () => {
  for (const rotate of [90, 180, 270]) {
    const doc = new mupdf.PDFDocument(SAMPLE);
    for (let p = 0; p < doc.countPages(); p++) doc.loadPage(p).getObject().put("Rotate", rotate);
    const rotated = doc.saveToBuffer("").asUint8Array().slice();
    const { scan, phs } = scanSample(rotated);
    assert.equal(scan.matches.length, 85, `matches at ${rotate}°`);
    const out = E.redact(rotated, scan.matches, { style: "placeholder", placeholders: phs });
    assert.ok(E.verify(out, scan.matches.map((m) => m.text)).ok, `verify at ${rotate}°`);
    // Where was "[SELLER_1]" drawn? It must sit inside one of the boxes of its group.
    const target = scan.matches.filter((m) => phs.get(E.normalize(m.text)) === "SELLER_1" && m.page === 0).flatMap((m) => m.rects);
    const d2 = new mupdf.PDFDocument(out);
    const pos = [];
    let line = "", cur = [];
    d2.loadPage(0).toStructuredText("").walk({
      onChar(c, origin, font, size, quad, color, bidi) { line += c; cur.push(origin); },
      endLine() { let i = line.indexOf("[SELLER_1]"); while (i >= 0) { pos.push(cur[i]); i = line.indexOf("[SELLER_1]", i + 1); } line = ""; cur = []; },
    });
    assert.ok(pos.length > 0, `placeholder found as one line of text at ${rotate}°`);
    for (const [x, y] of pos) assert.ok(target.some((r) => x >= r[0] - 1 && x <= r[2] + 1 && y >= r[1] - 1 && y <= r[3] + 1), `inside its box at ${rotate}°`);
  }
});

test("cleans hidden data: metadata, comments, links, bookmarks, attachments", () => {
  const doc = new mupdf.PDFDocument(SAMPLE);
  doc.setMetaData("info:Title", "Contract of María del Carmen Fernández Ruiz");
  doc.setMetaData("info:Author", "Notary office");
  const page = doc.loadPage(0);
  const note = page.createAnnotation("Text");
  note.setRect([10, 10, 30, 30]);
  note.setContents("Call María");
  page.createLink([50, 50, 150, 70], "https://example.com/maria");
  doc.insertEmbeddedFile("notes.txt", doc.addEmbeddedFile("notes.txt", "text/plain", "María's notes", new Date(), new Date()));
  doc.outlineIterator().insert({ title: "María", uri: "#page=1" });
  const dirty = doc.saveToBuffer("").asUint8Array().slice();

  const { scan } = scanSample(dirty);
  const before = E.verify(dirty, ["Nothing to find here"]);
  assert.ok(!before.ok && before.annotations && before.links && before.bookmarks && before.embedded && before.metadata.Title);
  const out = E.redact(dirty, scan.matches);
  const rep = E.verify(out, scan.matches.map((m) => m.text));
  assert.ok(rep.ok, JSON.stringify(rep));
});

test("password-protected PDFs", () => {
  const doc = new mupdf.PDFDocument(SAMPLE);
  const locked = doc.saveToBuffer("encrypt=aes-256,user-password=secret,owner-password=owner").asUint8Array().slice();
  assert.throws(() => E.openPdf(locked), E.PasswordRequired);
  assert.throws(() => E.openPdf(locked, "wrong"), E.PasswordRequired);
  const { scan } = scanSample(locked, "secret");
  assert.equal(scan.matches.length, 85);
  const out = E.redact(locked, scan.matches, { password: "secret" });
  assert.ok(E.verify(out, scan.matches.map((m) => m.text)).ok);   // the output is not encrypted
});

test("placeholder leak check", () => {
  assert.deepEqual(E.placeholderLeak(["MRS_FERNANDEZ_RUIZ"], ["María del Carmen Fernández Ruiz"]), ["MRS_FERNANDEZ_RUIZ", "María del Carmen Fernández Ruiz"]);
  assert.ok(E.placeholderLeak(["DNI_50123456Q"], ["50123456Q"]));
  assert.ok(E.placeholderLeak(["ANA_1"], ["Ana"]));
  assert.equal(E.placeholderLeak(["MANANA"], ["Ana"]), null);
  assert.equal(E.placeholderLeak(["SELLER_1", "BUYERS_ADDRESS"], ["María del Carmen Fernández Ruiz", "Calle de la Prueba Imaginaria, 112, 5.º D"]), null);
});

test("CSV: header, quotes, comments, regex, Excel encodings", () => {
  const text = 'Source;Placeholder\n"Smith; Jones";  [la vendedora] \n# note;NO\nsolo\nre:case no\\.\\s*\\d+;Case No\n';
  assert.deepEqual(parseTermsCsv(text), { terms: ["Smith; Jones;LA_VENDEDORA", "solo"], regexes: ["case no\\.\\s*\\d+;CASE_NO"] });
  assert.equal(decodeCsv(new Uint8Array([0xef, 0xbb, 0xbf, 0x4a, 0x6f, 0x73, 0xc3, 0xa9])), "José");   // UTF-8 + BOM
  assert.equal(decodeCsv(new Uint8Array([0x4a, 0x6f, 0x73, 0xe9])), "José");                        // Windows-1252
  assert.deepEqual(E.splitMapping("re:a;b;REF"), ["re:a;b", "REF"]);
  assert.equal(E.cleanPlaceholder("Señora Núñez"), "SEÑORA_NÚÑEZ");
  assert.deepEqual(CSV.terms.length + CSV.regexes.length, 9);
});

test("LLM text keeps placeholders in reading order and leaks nothing", () => {
  const { scan, phs } = scanSample();
  const pages = E.anonymizedText(SAMPLE, scan.matches, (m) => `[${phs.get(E.normalize(m.text))}]`);
  const all = pages.map((p) => p.text).join("\n");
  assert.equal(pages.length, 6);
  assert.match(pages[0].text, /DOÑA\s+\[SELLER_1\],\s+mayor de edad/);
  assert.match(pages[0].text, /con DNI n\.º\s+\[DNI_1\]/);
  for (const ref of Object.values(REF)) {
    const re = E.termRegex(ref.text);
    assert.ok(!re.test(all), `"${ref.text}" must not appear`);
  }
});
