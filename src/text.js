// Pure text helpers shared by the page and the PDF engine (no MuPDF here, so the page stays light).

export const SEP = ";";
const W = "[\\p{L}\\p{N}_]";   // Unicode "word" character (Python's \w)
const ACCENTS = { a: "aáàâäã", e: "eéèêë", i: "iíìîï", o: "oóòôöõ", u: "uúùûü", n: "nñ", c: "cç", y: "yý" };

// Automatic placeholders are always in English, so the output doesn't depend on the UI language.
export const AUTO_PREFIX = { term: "TERM", dni: "DNI", cif: "CIF", iban: "IBAN", telefono: "PHONE",
                             email: "EMAIL", catastro: "CADASTRAL_REF" };

// Note: in justified text every word can be a separate "line", so patterns accept any whitespace.
export const PRESETS = {
  dni: String.raw`(?<!${W})(?:\d{8}|[XYZ]\d{7})(?:\s*-?\s*)[A-Z](?!${W})`,
  cif: String.raw`(?<!${W})[ABCDEFGHJNPQRSUVW]-?\d{7}[0-9A-J](?!${W})`,
  iban: String.raw`(?<!${W})[A-Z]{2}\d{2}(?:\s*[A-Z0-9]{4}){4,7}(?:\s*[A-Z0-9]{1,3})?(?!${W})`,
  telefono: String.raw`(?<![\d+])(?:\+34\s*[.-]?\s*)?[6789](?:\s*[.-]?\s*\d){8}(?!\d)`,
  email: String.raw`[\p{L}\p{N}_.+-]+@[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)+`,
  catastro: String.raw`(?<!${W})\d{7}[A-Z]{2}\d{4}[A-Z]\d{4}[A-Z]{2}(?!${W})`,
};
const PRESET_FLAGS = { email: "giu" };   // the others are case-sensitive, as in the Python engine

// ------------------------------------------------------------------ text helpers

/** Lowercase, no accents, collapsed spaces (used to group matches). */
export function normalize(s) {
  return s.normalize("NFD").toLowerCase().replace(/\p{Mn}/gu, "").split(/\s+/).filter(Boolean).join(" ");
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");

/** A literal word or phrase as a tolerant regular expression. */
export function termRegex(term, ignoreAccents = true, wholeWord = true) {
  const words = term.split(/\s+/).filter(Boolean).map((w) => [...w].map((ch) => {
    const base = normalize(ch);
    return ignoreAccents && ACCENTS[base] ? `[${ACCENTS[base]}]` : escapeRe(ch);
  }).join(""));
  let p = words.join("\\s+");
  if (wholeWord) p = `(?<!${W})${p}(?!${W})`;
  return new RegExp(p, "giu");
}

/** '[ buyer one ]' -> 'BUYER_ONE'. Letters, digits, spaces and _ - . / only; max 40. */
export function cleanPlaceholder(s) {
  return String(s).trim().replace(/^\[+|\]+$/g, "").replace(/[^\p{L}\p{N}_\s./-]/gu, "")
    .toUpperCase().split(/\s+/).filter(Boolean).join("_").slice(0, 40);
}

/** 'Juan Pérez;BUYER' -> ['Juan Pérez', 'BUYER']. Splits on the LAST ';'. */
export function splitMapping(line) {
  const i = line.lastIndexOf(SEP);
  return i < 0 ? [line.trim(), ""] : [line.slice(0, i).trim(), cleanPlaceholder(line.slice(i + 1))];
}

/** Throws SyntaxError with the offending expression if a user regex is invalid. */
export function userRegex(r) {
  // A literal space must also match line breaks in the PDF.
  return new RegExp(r.replace(/(?<!\\) +/g, "\\s+"), "giu");
}

/** terms / regexes: 'text' or 'text;PLACEHOLDER'. presets: ids from PRESETS. */
export function buildRules(terms = [], regexes = [], presets = [], ignoreAccents = true, wholeWord = true) {
  const rules = [];
  for (const [t, ph] of terms.map(splitMapping)) {
    if (t) rules.push({ kind: "term", value: t, ph, re: termRegex(t, ignoreAccents, wholeWord) });
  }
  for (const [r, ph] of regexes.map(splitMapping)) {
    if (r) rules.push({ kind: "regex", value: r, ph, re: userRegex(r) });
  }
  for (const k of presets) {
    if (PRESETS[k]) rules.push({ kind: "preset", value: k, ph: "", re: new RegExp(PRESETS[k], PRESET_FLAGS[k] || "gu") });
  }
  return rules;
}

/**
 * Does any placeholder contain removed text, whole or one of its words? ("María Fernández" ->
 * "MRS_FERNANDEZ" would show the surname again.) Whole words of 3+ letters are compared (so "ANA"
 * doesn't trigger inside "MAÑANA"), and for long texts such as an ID or IBAN, the whole squashed text.
 */
export function placeholderLeak(placeholders, removed) {
  const squash = (s) => [...normalize(s)].filter((c) => /[\p{L}\p{N}]/u.test(c)).join("");
  const words = (s) => new Set(normalize(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3));
  for (const ph of [...new Set(placeholders)].sort()) {
    const phWords = words(ph);
    const phSquash = squash(ph);
    for (const t of [...new Set(removed)].sort()) {
      const whole = squash(t);
      if ((whole.length >= 6 && phSquash.includes(whole)) || [...words(t)].some((w) => phWords.has(w))) return [ph, t];
    }
  }
  return null;
}
