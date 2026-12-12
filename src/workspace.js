// The workspace: anonymized contracts and their check results, kept in this tab's memory only.
// "Save workspace" downloads it as one file; "Open workspace" restores it. The mapping is never kept.
const docs = [];
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

export const onChange = (fn) => listeners.add(fn);
export const allDocs = () => docs;
export const getDoc = (id) => docs.find((d) => d.id === id);

/** { name, pdf: Uint8Array, pages: [{ page, text }], placeholders } -> doc */
export function addDoc({ name, pdf, pages, placeholders }) {
  const doc = { id: crypto.randomUUID(), name, addedAt: new Date().toISOString(), pdf, pages, placeholders: placeholders || [], check: null };
  docs.push(doc);
  emit();
  return doc;
}

export function removeDoc(id) {
  const i = docs.findIndex((d) => d.id === id);
  if (i >= 0) { docs.splice(i, 1); emit(); }
}

/** check: { checklistName, checkedAt, model, items, findings, result: { rows, overall, counts } } */
export function setCheck(id, check) {
  const d = getDoc(id);
  if (d) { d.check = check; emit(); }
}

function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function toFile() {
  const data = { format: "drisk-workspace", version: 1, savedAt: new Date().toISOString(),
                 docs: docs.map((d) => ({ ...d, pdf: toBase64(d.pdf) })) };
  return new TextEncoder().encode(JSON.stringify(data));
}

/** Replaces documents with the same id and adds the rest. Throws on a file that isn't a workspace. */
export function openFile(text) {
  const data = JSON.parse(text);
  if (data?.format !== "drisk-workspace" || !Array.isArray(data.docs)) throw new Error("not a workspace");
  for (const d of data.docs) {
    if (!d.id || !d.name || !d.pdf || !Array.isArray(d.pages)) throw new Error("bad document");
    const doc = { id: d.id, name: d.name, addedAt: d.addedAt, pdf: fromBase64(d.pdf), pages: d.pages,
                  placeholders: d.placeholders || [], check: d.check || null };
    const i = docs.findIndex((x) => x.id === doc.id);
    if (i >= 0) docs[i] = doc; else docs.push(doc);
  }
  emit();
  return data.docs.length;
}
