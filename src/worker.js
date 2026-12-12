// Runs the PDF engine off the main thread and keeps the open document's state.
// Messages: { id, method, args } -> { id, result }. Errors come back as { error: code, ... }.
import wasmUrl from "../node_modules/mupdf/dist/mupdf-wasm.wasm?url";
import { mappingCsv } from "./csv.js";

// Tell MuPDF.js where its WebAssembly file is (served from this same site), then load it.
globalThis.$libmupdf_wasm_Module = { locateFile: () => wasmUrl };
const E = await import("./engine.js");

const S = {};
function reset() {
  Object.assign(S, { data: null, name: "", pages: 0, password: null, groups: new Map(), defaults: new Map(),
                     settings: [true, true], result: null, resultOk: false, appliedSig: null, applied: null,
                     usedPlaceholders: [] });
}
reset();

const err = (code, extra = {}) => ({ error: code, ...extra });

function probe() {
  try {
    const doc = E.openPdf(S.data, S.password);
    S.pages = doc.countPages();
    doc.destroy?.();
  } catch (e) {
    if (e instanceof E.PasswordRequired) return { name: S.name, needs_password: true };
    reset();
    return err("bad_pdf");
  }
  return { name: S.name, pages: S.pages };
}

/** Effective placeholder per selected group: what the user typed in the list, or the default. */
function placeholdersFor(keys, edited = {}) {
  const out = new Map();
  for (const k of keys) if (S.groups.has(k)) out.set(k, E.cleanPlaceholder(edited[k] ?? "") || S.defaults.get(k) || "TERM");
  return out;
}
const selected = (keys) => keys.flatMap((k) => S.groups.get(k) ?? []);

const handlers = {
  presets: () => Object.keys(E.PRESETS),

  open({ bytes, name }) {
    reset();
    S.data = bytes;
    S.name = name;
    return probe();
  },

  unlock({ password }) {
    S.password = password;
    const res = probe();
    if (res.needs_password) { S.password = null; return err("bad_password"); }
    return res;
  },

  scan({ terms = [], regexes = [], presets = [], ignore_accents = true, whole_word = true }) {
    if (!S.data) return err("no_pdf");
    for (const r of regexes) {
      const [src] = E.splitMapping(r);
      try { E.userRegex(src); } catch (e) { return err("bad_regex", { value: src, detail: e.message }); }
    }
    const rules = E.buildRules(terms, regexes, presets, ignore_accents, whole_word);
    if (!rules.length) return err("no_rules");
    const doc = E.openPdf(S.data, S.password);
    let scan;
    try { scan = E.scanDoc(doc, rules); } finally { doc.destroy?.(); }
    S.groups = E.groupMatches(scan.matches);
    S.defaults = E.defaultPlaceholders(S.groups);
    S.settings = [ignore_accents, whole_word];
    S.result = null; S.resultOk = false; S.appliedSig = null;
    const rows = [...S.groups].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
    return {
      rows: rows.map(([k, items]) => ({
        key: k, text: items[0].text, kind: items[0].kind, value: items[0].value,
        placeholder: S.defaults.get(k), count: items.length, pages: [...new Set(items.map((m) => m.page + 1))].sort((a, b) => a - b),
      })),
      total: scan.matches.length,
      page_count: scan.pageCount,
      pages_without_text: scan.pagesWithoutText.map((p) => p + 1),
    };
  },

  /** page starts at 1. Returns the original page, the boxes to highlight and, if applied, the result. */
  preview({ page, keys, sig, zoom = 1.4 }) {
    const p = page - 1;
    const rects = selected(keys).filter((m) => m.page === p).flatMap((m) => m.rects).map((r) => r.map((v) => v * zoom));
    const out = { before: E.renderPage(S.data, p, zoom, S.password), rects };
    if (S.result && S.appliedSig === sig) out.after = E.renderPage(S.result, p, zoom);
    return out;
  },

  apply({ keys, style, placeholders, label, sig }) {
    const sel = selected(keys);
    if (!sel.length) return err("nothing_selected");
    const phs = placeholdersFor(keys, placeholders);
    if (style === "placeholder") {
      const leak = E.placeholderLeak([...phs.values()], sel.map((m) => m.text));
      if (leak) return err("placeholder_leak", { value: leak[0], text: leak[1] });
    }
    const out = E.redact(S.data, sel, { style, password: S.password, label, placeholders: phs });
    const rep = E.verify(out, sel.map((m) => m.text), ...S.settings);
    S.result = out; S.resultOk = rep.ok; S.appliedSig = sig;
    S.usedPlaceholders = style === "placeholder" ? [...new Set(phs.values())].sort() : [];
    // For the LLM export: what replaces each removed text in the reading-order text.
    S.applied = { matches: sel, replace: (m) => (style === "placeholder" ? `[${phs.get(E.normalize(m.text))}]` : label) };
    const problems = rep.leftovers.map((m) => ({ type: "leftover", page: m.page + 1, text: m.text }));
    if (Object.keys(rep.metadata).length) problems.push({ type: "metadata", value: Object.keys(rep.metadata).join(", ") });
    for (const kind of ["annotations", "widgets", "links", "bookmarks", "embedded"]) {
      if (rep[kind]) problems.push({ type: kind, value: rep[kind] });
    }
    return { ok: rep.ok, problems, removed: sel.length };
  },

  /** The verified PDF (copy, so the stored result stays usable). */
  result() {
    if (!(S.result && S.resultOk)) return err("no_result");
    return { bytes: S.result.slice(), name: S.name };
  },

  /** text;placeholder of the selection. It's the key to re-identify people: only on request. */
  mapping({ keys, placeholders }) {
    const phs = placeholdersFor(keys, placeholders);
    if (!phs.size) return err("nothing_selected");
    return { bytes: mappingCsv([...phs].map(([k, ph]) => [S.groups.get(k)[0].text, ph])), name: S.name };
  },

  /** Anonymized text page by page, for an LLM. Never contains the mapping. */
  llm({ fileName }) {
    const pages = anonymizedPages();
    if (pages.error) return pages;
    const json = {
      document: fileName,
      pages,
      placeholders: S.usedPlaceholders,
      verified: true,
      engine: `dRisk ${__APP_VERSION__} / MuPDF ${__MUPDF_VERSION__}`,
    };
    return { bytes: new TextEncoder().encode(JSON.stringify(json, null, 2) + "\n"), name: S.name };
  },

  /** Everything the workspace keeps of a verified result: anonymized PDF + text. Never the mapping. */
  snapshot() {
    const pages = anonymizedPages();
    if (pages.error) return pages;
    return { bytes: S.result.slice(), pages, placeholders: S.usedPlaceholders, name: S.name };
  },

  /** Text of any PDF (a checklist), without touching the open contract. */
  pdfText({ bytes }) {
    let doc;
    try { doc = E.openPdf(bytes); } catch (e) { return err(e instanceof E.PasswordRequired ? "checklist_password" : "bad_pdf"); }
    doc.destroy?.();
    const pages = E.pagesText(bytes);
    if (!pages.some((p) => p.text.trim())) return err("checklist_no_text");
    return { pages };
  },
};

/** Reading-order anonymized text, checked like the PDF: none of the removed texts may appear in it. */
function anonymizedPages() {
  if (!(S.result && S.resultOk)) return err("no_result");
  const pages = E.anonymizedText(S.data, S.applied.matches, S.applied.replace, S.password);
  for (const t of new Set(S.applied.matches.map((m) => m.text))) {
    const re = E.termRegex(t, ...S.settings);
    if (pages.some((p) => { re.lastIndex = 0; return re.test(p.text); })) return err("llm_leak", { text: t });
  }
  return pages;
}

self.onmessage = ({ data: { id, method, args } }) => {
  let result;
  try {
    result = handlers[method] ? handlers[method](args ?? {}) : err("unexpected", { detail: `unknown method ${method}` });
  } catch (e) {
    result = err("unexpected", { detail: String(e?.message ?? e) });
  }
  const transfer = [];
  if (result?.bytes) transfer.push(result.bytes.buffer);
  if (result?.before) transfer.push(result.before.png.buffer);
  if (result?.after) transfer.push(result.after.png.buffer);
  self.postMessage({ id, result }, transfer);
};

self.postMessage({ ready: true });
