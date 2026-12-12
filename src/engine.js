// dRisk engine: find → redact → clean → verify, entirely in the browser (MuPDF.js).
//
// Port of Anonimizator's Python engine (redactor.py). The text is REMOVED from the PDF content
// (not hidden under a layer), hidden data is cleaned, and the result is re-read to check that
// nothing is left. tests/parity.test.js keeps this engine in line with the Python reference.
import * as mupdf from "mupdf";

export * from "./text.js";
import { AUTO_PREFIX, normalize, termRegex } from "./text.js";

export class PasswordRequired extends Error {}

// ------------------------------------------------------------------ documents

export function openPdf(data, password) {
  const doc = new mupdf.PDFDocument(data);
  if (doc.needsPassword() && !(password && doc.authenticatePassword(password))) {
    doc.destroy?.();
    throw new PasswordRequired("password");
  }
  return doc;
}

// ------------------------------------------------------------------ search

/** Page text + the box (and line) of every character, in the same layout as the Python engine. */
function pageIndex(page) {
  const chars = [];
  const boxes = [];
  let line = -1;
  page.toStructuredText("").walk({
    beginLine() { line++; },
    onChar(c, origin, _font, size, quad) {
      const xs = [quad[0], quad[2], quad[4], quad[6]];
      // "Small glyph heights": the box is one font size tall on the baseline, so a redaction
      // never bites letters on the lines above or below.
      const rect = [Math.min(...xs), origin[1] - size * 0.8, Math.max(...xs), origin[1] + size * 0.2];
      for (const ch of c) { chars.push(ch); boxes.push([line, rect]); }
    },
    endLine() { chars.push("\n"); boxes.push(null); },
    endTextBlock() { chars.push("\n"); boxes.push(null); },
  });
  return { chars, boxes };
}

const union = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

export function scanDoc(doc, rules) {
  const matches = [];
  const pagesWithoutText = [];
  const pageCount = doc.countPages();
  for (let p = 0; p < pageCount; p++) {
    const { chars, boxes } = pageIndex(doc.loadPage(p));
    const text = chars.join("");
    if (!text.trim()) { pagesWithoutText.push(p); continue; }
    // Map UTF-16 offsets (JS regex) to code-point offsets (our char arrays).
    const cp = new Int32Array(text.length + 1);
    for (let i = 0, k = 0; i <= text.length; k++) { cp[i] = k; i += (text.codePointAt(i) ?? 0) > 0xffff ? 2 : 1; }
    for (const rule of rules) {
      rule.re.lastIndex = 0;
      for (const m of text.matchAll(rule.re)) {
        if (!m[0].trim()) continue;
        const perLine = new Map();
        for (let i = cp[m.index]; i < cp[m.index + m[0].length]; i++) {
          const b = boxes[i];
          if (!b || /\s/.test(chars[i])) continue;
          perLine.set(b[0], perLine.has(b[0]) ? union(perLine.get(b[0]), b[1]) : b[1]);
        }
        if (perLine.size) {
          matches.push({ page: p, text: m[0].split(/\s+/).join(" "), rects: [...perLine.values()],
                         kind: rule.kind, value: rule.value, ph: rule.ph,
                         start: cp[m.index], end: cp[m.index + m[0].length] });   // code points in the page text
        }
      }
    }
  }
  return { matches, pageCount, pagesWithoutText };
}

/** Groups by normalized text ("José" and "JOSE" go together). Map keeps first-seen order. */
export function groupMatches(matches) {
  const groups = new Map();
  for (const m of matches) {
    const k = normalize(m.text);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(m);
  }
  return groups;
}

/**
 * Placeholder of each group: the user's, or an automatic one ([DNI_1], [TERM_2]…), numbered in
 * order of appearance. The same text always gets the same number, so an LLM can tell [DNI_1]
 * from [DNI_2] without seeing the data.
 */
export function defaultPlaceholders(groups) {
  const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  const first = new Map([...groups].map(([k, g]) => [k, g.map((m) => [m.page, m.rects[0][1], m.rects[0][0]]).sort(cmp)[0]]));
  const out = new Map();
  const counters = {};
  for (const k of [...groups.keys()].sort((a, b) => cmp(first.get(a), first.get(b)))) {
    const mapped = groups.get(k).find((m) => m.ph)?.ph;
    if (mapped) { out.set(k, mapped); continue; }
    const m = groups.get(k)[0];
    const prefix = AUTO_PREFIX[m.kind === "preset" ? m.value : "term"] || "TERM";
    counters[prefix] = (counters[prefix] || 0) + 1;
    out.set(k, `${prefix}_${counters[prefix]}`);
  }
  return out;
}

// ------------------------------------------------------------------ redaction

const pdfHex = (s) => "<" + [...s].map((c) => (c.codePointAt(0) <= 0xff ? c.codePointAt(0) : 0x3f).toString(16).padStart(2, "0")).join("") + ">";
const num = (n) => (Math.abs(n) < 1e-6 ? 0 : n).toFixed(3);

/**
 * Writes white text, centred and shrunk to fit, inside each box (page coordinates).
 * Works on rotated pages: the text is drawn upright as the reader sees the page.
 */
function drawLabels(doc, page, font, fontRef, items) {
  const po = page.getObject();
  let res = po.getInheritable("Resources");
  if (res.isNull()) res = doc.newDictionary();
  else res = res.resolve();
  // Give the page its own Resources/Font so an inherited dictionary isn't shared and modified.
  const ownRes = doc.newDictionary();
  for (const k of ["Font", "XObject", "ExtGState", "ColorSpace", "Pattern", "Shading", "Properties", "ProcSet"]) {
    const v = res.get(k);
    if (!v.isNull()) ownRes.put(k, k === "Font" ? copyDict(doc, v.resolve()) : v);
  }
  if (ownRes.get("Font").isNull()) ownRes.put("Font", doc.newDictionary());
  ownRes.get("Font").put("DRiskHelv", fontRef);
  po.put("Resources", ownRes);

  const toPdf = mupdf.Matrix.invert(page.getTransform());   // page space -> PDF user space
  let ops = "q\n1 1 1 rg\n";
  for (const [r, text] of items) {
    const w1 = [...text].reduce((s, c) => s + font.advanceGlyph(font.encodeCharacter(c.codePointAt(0))), 0);
    const h = r[3] - r[1];
    const w = r[2] - r[0];
    const fs = Math.min(h * 0.8, 9, w1 ? (w * 0.94) / w1 : 9);
    const x = r[0] + (w - w1 * fs) / 2;
    const y = r[1] + (h + fs * 0.7) / 2;
    // Text space (y up) -> page space (y down) at the baseline, then page -> PDF user space.
    const tm = mupdf.Matrix.concat([1, 0, 0, -1, x, y], toPdf);
    ops += `BT /DRiskHelv ${num(fs)} Tf ${tm.map(num).join(" ")} Tm ${pdfHex(text)} Tj ET\n`;
  }
  ops += "Q\n";
  const old = po.get("Contents");
  const arr = doc.newArray();
  arr.push(doc.addStream("q\n", {}));
  if (old.isArray()) for (let i = 0; i < old.length; i++) arr.push(old.get(i));
  else if (!old.isNull()) arr.push(old);
  arr.push(doc.addStream("Q\n" + ops, {}));
  po.put("Contents", arr);
}

function copyDict(doc, dict) {
  const out = doc.newDictionary();
  dict.forEach((v, k) => out.put(k, v));
  return out;
}

/**
 * Removes the text under the given matches and cleans everything hidden. Returns PDF bytes.
 * style: "box" (black), "label" (black + label in every box) or "placeholder" (black + [PLACEHOLDER]
 * of its group in the widest box of each occurrence; placeholders = Map(group key -> name)).
 */
export function redact(data, matches, { style = "box", password, label = "[REDACTED]", placeholders = new Map() } = {}) {
  const doc = openPdf(data, password);
  try {
    const pending = new Map();
    for (const m of matches) {
      const page = doc.loadPage(m.page);
      for (const r of m.rects) page.createAnnotation("Redact").setRect(r);
      if (!pending.has(m.page)) pending.set(m.page, []);
      if (style === "placeholder") {
        const widest = m.rects.reduce((a, b) => (b[2] - b[0] > a[2] - a[0] ? b : a));
        pending.get(m.page).push([widest, `[${placeholders.get(normalize(m.text))}]`]);
      } else if (style === "label") {
        for (const r of m.rects) pending.get(m.page).push([r, label]);
      }
    }
    const font = new mupdf.Font("Helvetica");
    let fontRef = null;
    for (let p = 0; p < doc.countPages(); p++) {
      const page = doc.loadPage(p);
      // Remove the text under the boxes and erase the pixels of overlapping images.
      page.applyRedactions(true, mupdf.PDFPage.REDACT_IMAGE_PIXELS, mupdf.PDFPage.REDACT_LINE_ART_NONE,
                           mupdf.PDFPage.REDACT_TEXT_REMOVE);
      if (pending.get(p)?.length) {
        fontRef ??= doc.addSimpleFont(font, "Latin");
        drawLabels(doc, page, font, fontRef, pending.get(p));
      }
      // Comments, notes, form fields and links can contain data. Delete one at a time and re-read
      // the list: deleting while iterating a single snapshot skips items.
      for (let a; (a = page.getAnnotations()[0]);) page.deleteAnnotation(a);
      for (let w; (w = page.getWidgets()[0]);) page.deleteAnnotation(w);
      for (let l; (l = page.getLinks()[0]);) page.deleteLink(l);
      const po = page.getObject();
      for (const k of ["Annots", "Thumb", "PieceInfo", "Metadata", "AA"]) po.delete(k);
    }
    // Bookmarks, forms, scripts, attachments (Names), XMP metadata, tagged-PDF alt texts.
    const root = doc.getTrailer().get("Root");
    for (const k of ["Outlines", "AcroForm", "OpenAction", "AA", "Metadata", "Names", "PieceInfo",
                     "StructTreeRoot", "MarkInfo"]) root.delete(k);
    doc.getTrailer().delete("Info");
    // Full (non-incremental), unencrypted save: no earlier versions survive inside the file.
    return doc.saveToBuffer("garbage=4,compress,clean,sanitize,encrypt=none").asUint8Array().slice();
  } finally {
    doc.destroy?.();
  }
}

// ------------------------------------------------------------------ verification

/** Reopens the result and checks that nothing sensitive is left. */
export function verify(output, removedTexts, ignoreAccents = true, wholeWord = true) {
  const doc = openPdf(output);
  try {
    const rules = [...new Set(removedTexts)].sort().map((t) => ({ kind: "term", value: t, ph: "", re: termRegex(t, ignoreAccents, wholeWord) }));
    const scan = scanDoc(doc, rules);
    let annotations = 0, widgets = 0, links = 0;
    for (let p = 0; p < doc.countPages(); p++) {
      const page = doc.loadPage(p);
      annotations += page.getAnnotations().length;
      widgets += page.getWidgets().length;
      links += page.getLinks().length;
    }
    const metadata = {};
    for (const k of ["Title", "Author", "Subject", "Keywords", "Creator", "Producer", "CreationDate", "ModDate"]) {
      const v = doc.getMetaData("info:" + k);
      // MuPDF may write its own producer; only flag values that don't come from MuPDF.
      if (v && !/mupdf/i.test(v)) metadata[k] = v;
    }
    const report = {
      leftovers: scan.matches.map((m) => ({ page: m.page, text: m.text })),
      metadata, annotations, widgets, links,
      bookmarks: (doc.loadOutline() || []).length,
      embedded: Object.keys(doc.getEmbeddedFiles()).length,
    };
    report.ok = !report.leftovers.length && !Object.keys(metadata).length && !annotations && !widgets
      && !links && !report.bookmarks && !report.embedded;
    return report;
  } finally {
    doc.destroy?.();
  }
}

// ------------------------------------------------------------------ output helpers

/** Plain text of every page (for the LLM-ready export). */
export function pagesText(data) {
  const doc = openPdf(data);
  try {
    const pages = [];
    for (let p = 0; p < doc.countPages(); p++) {
      pages.push({ page: p + 1, text: doc.loadPage(p).toStructuredText("").asText().replace(/[ \t]+\n/g, "\n").trim() });
    }
    return pages;
  } finally {
    doc.destroy?.();
  }
}

/**
 * Anonymized text of every page in reading order, for an LLM: the ORIGINAL text with each removed
 * span replaced in place by replacementFor(match) ("[SELLER_1]", "[REDACTED]"…). Text drawn on top of
 * the redacted PDF can't be used for this: extraction would put the placeholders at the end of the page.
 */
export function anonymizedText(data, matches, replacementFor, password) {
  const doc = openPdf(data, password);
  try {
    const pages = [];
    for (let p = 0; p < doc.countPages(); p++) {
      const { chars } = pageIndex(doc.loadPage(p));
      // Overlapping matches (e.g. a term and a data type) become one span with the first one's replacement.
      const spans = [];
      for (const m of matches.filter((x) => x.page === p).sort((a, b) => a.start - b.start || b.end - a.end)) {
        const last = spans[spans.length - 1];
        if (last && m.start < last[1]) last[1] = Math.max(last[1], m.end);
        else spans.push([m.start, m.end, replacementFor(m)]);
      }
      let text = "";
      let i = 0;
      for (const [a, b, rep] of spans) { text += chars.slice(i, a).join("") + rep; i = b; }
      text += chars.slice(i).join("");
      pages.push({ page: p + 1, text: text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() });
    }
    return pages;
  } finally {
    doc.destroy?.();
  }
}

/** PNG of one page at the given zoom. */
export function renderPage(data, pageNo, zoom = 1.4, password) {
  const doc = openPdf(data, password);
  try {
    const page = doc.loadPage(pageNo);
    const pix = page.toPixmap(mupdf.Matrix.scale(zoom, zoom), mupdf.ColorSpace.DeviceRGB, false, true);
    return { png: pix.asPNG().slice(), width: pix.getWidth(), height: pix.getHeight() };
  } finally {
    doc.destroy?.();
  }
}
