// Term lists and mapping files: two columns separated by ';' — text to remove ; placeholder (optional).
// Same rules as Anonimizator's parse_terms_csv / mapping_csv.
import { SEP, cleanPlaceholder, normalize } from "./text.js";

export const CSV_HEADER = ["source", "placeholder"];
const HEADERS = new Set(["source", "origen", "text", "texto", "original"]);

/** Excel saves UTF-8 (with or without BOM) or Windows-1252, depending on the version. */
export function decodeCsv(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** RFC 4180-style rows with ';' as separator ("" escapes a quote inside a quoted field). */
export function parseRows(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === SEP) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/**
 * Header row optional. '#' at the start = comment. 're:' at the start = regular expression.
 * Returns lines in the text-box format ('text' or 'text;PLACEHOLDER').
 */
export function parseTermsCsv(text) {
  const terms = [], regexes = [];
  parseRows(text).forEach((row, i) => {
    const src = (row[0] ?? "").trim();
    const ph = row.length > 1 ? cleanPlaceholder(row[1]) : "";
    if (!src || src.startsWith("#")) return;
    if (i === 0 && HEADERS.has(normalize(src))) return;
    const line = (s) => (ph ? `${s}${SEP}${ph}` : s);
    if (src.toLowerCase().startsWith("re:")) regexes.push(line(src.slice(3).trim()));
    else terms.push(line(src));
  });
  return { terms, regexes };
}

const quote = (s) => (/[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** Rows as a ';' CSV that Excel opens well (UTF-8 with BOM, CRLF). */
export function writeCsv(rows) {
  const body = rows.map((r) => r.map((c) => quote(String(c ?? ""))).join(SEP)).join("\r\n") + "\r\n";
  return new TextEncoder().encode("\uFEFF" + body);
}

/** The text -> placeholder map, in the same format it is loaded. */
export function mappingCsv(pairs) {
  return writeCsv([CSV_HEADER, ...pairs]);
}
