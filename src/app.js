// dRisk interface. The PDF engine runs in a Web Worker (worker.js); nothing is sent over the network.
import { I18N } from "./i18n.js";
import { decodeCsv, parseTermsCsv } from "./csv.js";
import { cleanPlaceholder, PRESETS } from "./text.js";
import * as WS from "./workspace.js";
import { initCheck } from "./tab-check.js";
import { initDash } from "./tab-dash.js";
import { initReport } from "./tab-report.js";

const $ = (id) => document.getElementById(id);
const state = { rows: [], selected: new Set(), pages: 0, applied: null, lastOk: false, presets: [],
                file: null, warnPages: [], report: null, ph: {} };   // ph: placeholders edited in the list
let lang = (() => {
  const l = (navigator.language || "en").toLowerCase();
  return l.startsWith("ca") ? "ca" : l.startsWith("es") ? "es" : "en";
})();

/* ---------------- worker (PDF engine) ---------------- */
const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
let seq = 0;
const pending = new Map();
let engineError = null;
const engineReady = new Promise((resolve) => {
  worker.addEventListener("message", ({ data }) => {
    if (data.ready) return resolve();
    pending.get(data.id)?.(data.result);
    pending.delete(data.id);
  });
  worker.addEventListener("error", (e) => {
    engineError = e.message || "worker error";
    for (const done of pending.values()) done({ error: "engine", detail: engineError });
    pending.clear();
    resolve();
  });
});

async function rpc(method, args = {}, transfer = []) {
  await engineReady;
  if (engineError) return { error: "engine", detail: engineError };
  return new Promise((done) => {
    const id = ++seq;
    pending.set(id, done);
    worker.postMessage({ id, method, args }, transfer);
  });
}

/* ---------------- texts ---------------- */
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
/* t(): translated text. Parameters are escaped. */
function t(key, params = {}) {
  const s = I18N[lang][key] ?? I18N.en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in params ? esc(params[k]) : `{${k}}`));
}

/* tx(): the same text with parameters as plain text (for textContent, titles and confirm dialogs). */
function tx(key, params = {}) {
  const s = I18N[lang][key] ?? I18N.en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in params ? String(params[k]) : `{${k}}`));
}
const LIGHT_EMOJI = { red: "🔴", yellow: "🟡", green: "🟢" };
const lightLabel = (c) => `${LIGHT_EMOJI[c]} ${esc(tx("light_" + c))}`;

const TAB_STEP = { anon: 1, check: 2, dash: 3 };
function renderSubtitle() {
  const tab = state.tab || "anon";
  document.querySelector(".subtitle").textContent = TAB_STEP[tab]
    ? tx("subtitle_tab", { n: TAB_STEP[tab], tab: tx("tab_" + tab) })
    : tx("tab_" + tab);   // the demo tab is not a workflow step
}

function applyStatic() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => (el.placeholder = I18N[lang][el.dataset.i18nPh]));
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => el.setAttribute("aria-label", t(el.dataset.i18nAria)));
  $("lang").value = lang;
  renderSubtitle();
}

function busy(on, key = "busy") { $("busy").classList.toggle("on", on); $("busyMsg").textContent = t(key); }
function style() { return document.querySelector('input[name="style"]:checked').value; }
function keys() { return [...state.selected].sort(); }
function phOf(r) { return state.ph[r.key] || r.placeholder; }
function phs() { return Object.fromEntries(state.rows.filter((r) => state.selected.has(r.key)).map((r) => [r.key, phOf(r)])); }
function sig() { return JSON.stringify([keys(), style(), lang, style() === "placeholder" ? phs() : null]); }
function errText(r) { return t("e_" + r.error, r); }
const stem = () => (state.file?.name || "document.pdf").replace(/\.pdf$/i, "");

async function call(method, busyKey, args, transfer) {
  busy(true, engineError || state.engineLoaded ? busyKey : "busy_engine");
  try {
    const res = await rpc(method, args, transfer);
    state.engineLoaded = true;
    if (res && res.error) { showReport({ kind: "err", text: errText(res) }); return null; }
    return res;
  } catch (e) {
    showReport({ kind: "err", text: t("e_unexpected", { detail: String(e) }) }); return null;
  } finally { busy(false); }
}

/* The report is kept as data so it can be redrawn when the language changes. */
function showReport(rep) {
  state.report = rep;
  renderReport();
  if (rep && rep.kind === "err" && $("work").hidden) alert(rep.text.replace(/<[^>]+>/g, ""));
}
function renderReport() {
  const r = state.report;
  if (!r) { $("report").innerHTML = ""; return; }
  let html = r.text;
  if (r.type === "ok") html = t("ok_report", { n: r.n });
  if (r.type === "fail") html = t("fail_report");
  if (r.type === "saved") html = t("saved", { p: r.path });
  if (r.type === "map_saved") html = t("map_saved", { p: r.path });
  if (r.type === "llm_saved") html = t("llm_saved", { p: r.path });
  if (r.type === "none") html = t("no_matches");
  const items = (r.problems || []).map((p) => t("p_" + p.type, p));
  $("report").innerHTML = `<div class="alert ${r.kind}">${html}${items.length ? "<ul>" + items.map((i) => `<li>${i}</li>`).join("") + "</ul>" : ""}</div>`;
}

function download(bytes, name, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/* ---------------- language ---------------- */
async function setLang(l) {
  lang = l;
  applyStatic();
  renderPresets();
  renderFile();
  if (!$("work").hidden) { renderWarn(); renderRows(); refreshPages(false); await renderPreview(); }
  renderWsCount(); checkTab.render(); dashTab.render(); reportTab.render();
  if (state.report && state.report.kind === "err") state.report = null;   // old errors: gone
  renderReport();
}
$("lang").onchange = (e) => setLang(e.target.value);

/* ---------------- document ---------------- */
function renderFile() {
  const f = state.file;
  if (!f) return;
  $("fileInfo").hidden = false;
  $("fileInfo").innerHTML = `<b>${esc(f.name)}</b>` + (f.pages ? `<br>${t("pages", { n: f.pages })}` : "");
}
function setFile(res) {
  state.file = res;
  renderFile();
  $("pwBox").hidden = !res.needs_password;
  $("btnScan").disabled = !!res.needs_password;
  $("work").hidden = true; $("empty").hidden = false; state.report = null; renderReport();
  if (res.needs_password) $("pw").focus();
}

async function openPdfFile(file) {
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") return showReport({ kind: "err", text: t("e_not_pdf", { name: file.name }) });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const r = await call("open", "busy_open", { bytes, name: file.name }, [bytes.buffer]);
  if (r) setFile(r);
}

async function loadCsvFile(file) {
  if (!/\.csv$/i.test(file.name)) return showReport({ kind: "err", text: t("e_not_csv", { name: file.name }) });
  busy(true, "busy_terms");
  try {
    const { terms, regexes } = parseTermsCsv(decodeCsv(new Uint8Array(await file.arrayBuffer())));
    const add = (el, list) => { const cur = el.value.trim(); el.value = (cur ? cur + "\n" : "") + list.join("\n"); };
    add($("terms"), terms); add($("regexes"), regexes);
  } finally { busy(false); }
}

$("btnOpen").onclick = () => $("pdfInput").click();
$("pdfInput").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) openPdfFile(f); };
$("btnTerms").onclick = () => $("csvInput").click();
$("csvInput").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) loadCsvFile(f); };
$("btnUnlock").onclick = async () => {
  const r = await call("unlock", "busy_unlock", { password: $("pw").value });
  $("pw").value = "";
  if (r) setFile(r);
};
$("pw").onkeydown = (e) => { if (e.key === "Enter") $("btnUnlock").click(); };

/* Drop a PDF or a .csv list anywhere on the page. */
let dragDepth = 0;
document.addEventListener("dragenter", (e) => { e.preventDefault(); dragDepth++; document.body.classList.add("dragging"); });
document.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove("dragging"); } });
document.addEventListener("dragover", (e) => e.preventDefault());
document.addEventListener("drop", (e) => {
  e.preventDefault(); dragDepth = 0; document.body.classList.remove("dragging");
  for (const f of e.dataTransfer.files) (/\.csv$/i.test(f.name) ? loadCsvFile : openPdfFile)(f);
});

/* ---------------- search ---------------- */
function renderPresets() {
  const checked = new Set([...document.querySelectorAll("#presets input:checked")].map((i) => i.value));
  const first = !document.querySelector("#presets input");
  $("presets").innerHTML = state.presets.map((id) =>
    `<label class="check"><input type="checkbox" value="${id}" ${first || checked.has(id) ? "checked" : ""}> ${esc(t("preset_" + id))}</label>`).join("");
}

$("btnScan").onclick = async () => {
  const lines = (id) => $(id).value.split("\n").map((s) => s.trim()).filter(Boolean);
  const r = await call("scan", "busy_scan", {
    terms: lines("terms"), regexes: lines("regexes"),
    presets: [...document.querySelectorAll("#presets input:checked")].map((i) => i.value),
    ignore_accents: $("optAccents").checked, whole_word: $("optWhole").checked,
  });
  if (!r) return;
  state.rows = r.rows; state.pages = r.page_count; state.applied = null; state.lastOk = false;
  state.selected = new Set(r.rows.map((x) => x.key));
  state.ph = {};
  state.warnPages = r.pages_without_text;
  $("empty").hidden = true; $("work").hidden = false;
  showReport(r.rows.length ? null : { kind: "ok", type: "none" });
  $("mTotal").textContent = r.total;
  $("mDistinct").textContent = r.rows.length;
  renderWarn(); renderRows(); refreshPages(true); await renderPreview();
};

function renderWarn() {
  $("warnScan").hidden = !state.warnPages.length;
  $("warnScan").innerHTML = t("warn_scan", { p: state.warnPages.join(", ") });
}

function ruleLabel(r) {
  if (r.kind === "preset") return t("preset_" + r.value);
  return `${t(r.kind === "regex" ? "rule_regex" : "rule_term")}: ${r.value}`;
}

function renderRows() {
  $("rows").innerHTML = state.rows.map((r) => `
    <tr class="${state.selected.has(r.key) ? "" : "off"}">
      <td><input type="checkbox" data-key="${esc(r.key)}" ${state.selected.has(r.key) ? "checked" : ""}></td>
      <td class="text">${esc(r.text)}</td>
      <td><span class="rule">${esc(ruleLabel(r))}</span></td>
      <td><input class="ph" data-ph="${esc(r.key)}" value="${esc(phOf(r))}" spellcheck="false" aria-label="${esc(t("th_ph"))}"></td>
      <td class="num">${r.count}</td>
      <td>${r.pages.join(", ")}</td>
    </tr>`).join("");
  const pages = new Set(state.rows.filter((r) => state.selected.has(r.key)).flatMap((r) => r.pages));
  $("mPages").textContent = t("of", { a: pages.size, b: state.pages });
}

$("rows").onchange = (e) => {
  const p = e.target.dataset.ph;
  if (p !== undefined) {   // placeholder edited: empty = back to the default
    const v = cleanPlaceholder(e.target.value);
    if (v) state.ph[p] = v; else delete state.ph[p];
    e.target.value = phOf(state.rows.find((r) => r.key === p));
    renderPreview(); return;
  }
  const k = e.target.dataset.key; if (!k) return;
  e.target.checked ? state.selected.add(k) : state.selected.delete(k);
  selectionChanged();
};
$("selAll").onclick = () => { state.rows.forEach((r) => state.selected.add(r.key)); selectionChanged(); };
$("selNone").onclick = () => { state.selected.clear(); selectionChanged(); };
document.querySelectorAll('input[name="style"]').forEach((i) => (i.onchange = () => { if (!$("work").hidden) selectionChanged(); }));

function selectionChanged() { renderRows(); refreshPages(false); renderPreview(); }

/* ---------------- preview ---------------- */
function refreshPages(jumpToFirst) {
  const counts = {};
  state.rows.filter((r) => state.selected.has(r.key)).forEach((r) => r.pages.forEach((p) => (counts[p] = (counts[p] || 0) + 1)));
  const cur = Number($("page").value) || 1;
  $("page").innerHTML = Array.from({ length: state.pages }, (_, i) => i + 1)
    .map((p) => `<option value="${p}">${t("page_opt", { p })}${counts[p] ? " · " + (counts[p] === 1 ? t("texts_one") : t("texts_many", { n: counts[p] })) : ""}</option>`).join("");
  const first = Object.keys(counts).map(Number).sort((a, b) => a - b)[0] || 1;
  $("page").value = jumpToFirst ? first : Math.min(cur, state.pages);
}

async function draw(canvas, img, rects = []) {
  const bmp = await createImageBitmap(new Blob([img.png], { type: "image/png" }));
  canvas.width = bmp.width; canvas.height = bmp.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bmp, 0, 0);
  ctx.fillStyle = "rgba(255, 204, 0, 0.45)"; ctx.strokeStyle = "rgb(217, 26, 26)"; ctx.lineWidth = 1;
  for (const [x0, y0, x1, y1] of rects) { ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); }
}

let previewSeq = 0;
async function renderPreview() {
  const mine = ++previewSeq;
  const page = Number($("page").value) || 1;
  const r = await rpc("preview", { page, keys: keys(), sig: sig() });
  if (mine !== previewSeq) return;   // a newer preview was requested meanwhile
  if (!r || r.error) return showReport({ kind: "err", text: r ? errText(r) : t("e_unexpected", { detail: "preview" }) });
  await draw($("cvBefore"), r.before, r.rects);
  const fresh = state.applied === sig();
  const after = fresh ? r.after : null;
  $("cvAfter").hidden = !after;
  if (after) await draw($("cvAfter"), after);
  $("afterPh").hidden = !!after;
  $("afterPh").textContent = state.applied && !fresh ? t("after_stale") : t("after_ph");
  $("btnSave").hidden = $("btnLlm").hidden = !(fresh && state.lastOk);
  $("btnAddWs").hidden = !(fresh && state.lastOk) || state.addedSig === sig();
  if (state.applied && !fresh && state.report && state.report.kind !== "err") { state.report = null; renderReport(); }
}
$("page").onchange = renderPreview;
$("prev").onclick = () => { const s = $("page"); if (s.selectedIndex > 0) { s.selectedIndex--; renderPreview(); } };
$("next").onclick = () => { const s = $("page"); if (s.selectedIndex < s.options.length - 1) { s.selectedIndex++; renderPreview(); } };

/* ---------------- apply and download ---------------- */
$("btnApply").onclick = async () => {
  const s = sig();
  const r = await call("apply", "busy_apply", { keys: keys(), style: style(), placeholders: phs(), label: t("label"), sig: s });
  if (!r) return;
  state.applied = s; state.lastOk = r.ok;
  showReport(r.ok ? { kind: "ok", type: "ok", n: r.removed } : { kind: "err", type: "fail", problems: r.problems });
  await renderPreview();
};

$("btnSave").onclick = async () => {
  const r = await call("result", "busy_save");
  if (!r) return;
  const name = stem() + t("suffix") + ".pdf";
  download(r.bytes, name, "application/pdf");
  showReport({ kind: "ok", type: "saved", path: name });
};

$("btnLlm").onclick = async () => {
  const name = stem() + t("suffix") + t("llm_suffix") + ".json";
  const r = await call("llm", "busy_save", { fileName: stem() + t("suffix") + ".pdf" });
  if (!r) return;
  download(r.bytes, name, "application/json");
  showReport({ kind: "ok", type: "llm_saved", path: name });
};

$("btnMap").onclick = async () => {
  const r = await call("mapping", "busy_map", { keys: keys(), placeholders: phs() });
  if (!r) return;
  const name = stem() + t("map_suffix") + ".csv";
  download(r.bytes, name, "text/csv");
  showReport({ kind: "warn", type: "map_saved", path: name });
};

/* ---------------- workspace ---------------- */
$("btnAddWs").onclick = async () => {
  const s = sig();
  const r = await call("snapshot", "busy_save");
  if (!r) return;
  const name = stem() + t("suffix") + ".pdf";
  WS.addDoc({ name, pdf: r.bytes, pages: r.pages, placeholders: r.placeholders });
  state.addedSig = s;
  $("btnAddWs").hidden = true;
  showReport({ kind: "ok", text: t("ws_added", { p: name }) });
};

function renderWsCount(msg) {
  const n = WS.allDocs().length;
  $("wsCount").innerHTML = msg ?? (n ? esc(n === 1 ? tx("ws_count_one") : tx("ws_count", { n })) : "");
}
let wsMsgTimer;
function wsMessage(html) { renderWsCount(html); clearTimeout(wsMsgTimer); wsMsgTimer = setTimeout(() => renderWsCount(), 8000); }
WS.onChange(() => renderWsCount());

$("btnWsSave").onclick = () => {
  if (!WS.allDocs().length) return wsMessage(esc(tx("ws_empty_save")));
  const name = `drisk-workspace-${new Date().toISOString().slice(0, 10)}.json`;
  download(WS.toFile(), name, "application/json");
  wsMessage(t("ws_saved", { p: name }));
};
$("btnWsOpen").onclick = () => $("wsInput").click();
$("wsInput").onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  busy(true, "busy_ws");
  try { wsMessage(esc(tx("ws_opened", { n: WS.openFile(await f.text()) }))); }
  catch { wsMessage(esc(tx("e_ws_file"))); }
  finally { busy(false); }
};

/* ---------------- tabs ---------------- */
function gotoTab(name) {
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  document.querySelectorAll(".tab-panel").forEach((p) => (p.hidden = p.id !== `tab-${name}`));
  state.tab = name;
  renderSubtitle();
  if (name === "dash") dashTab.render();
  if (name === "report") reportTab.open(); else reportTab.hide();
}
document.querySelectorAll(".tab").forEach((b) => (b.onclick = () => gotoTab(b.dataset.tab)));

const ctx = { $, t, tx, esc, rpc, busy, download, lang: () => lang, has: (k) => k in I18N.en, lightLabel,
              onChecked: () => gotoTab("dash") };
const checkTab = initCheck(ctx);
const dashTab = initDash(ctx);
const reportTab = initReport(ctx);

/* ---------------- start ---------------- */
applyStatic();
state.presets = Object.keys(PRESETS);
renderPresets();
checkTab.render();
dashTab.render();
