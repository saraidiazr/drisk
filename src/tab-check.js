// Tab 2 · Check: load and review a checklist (CSV, or PDF read by Claude), pick contracts, run the check.
import { parseChecklist, evaluate, SEVERITIES } from "./checklist.js";
import { decodeCsv, writeCsv } from "./csv.js";
import { postJson } from "./api.js";
import * as WS from "./workspace.js";

export function initCheck(ctx) {
  const { $, t, tx, esc, rpc, busy, download, lang } = ctx;
  const S = { name: "", source: "", items: [], errors: [], selected: new Set(), running: false };

  const apiError = (r) => {
    const key = "api_" + r.error;
    return ctx.has(key) ? tx(key) : ctx.has("e_" + r.error) ? tx("e_" + r.error) : tx("api_other", { detail: r.error });
  };
  const note = (kind, html) => { $("checkReport").innerHTML = html ? `<div class="alert ${kind}">${html}</div>` : ""; };
  const need = () => {
    if (!$("accessCode").value.trim()) return t("need_code");
    if (!$("consent").checked) return t("need_consent");
    return null;
  };

  /* ---------- checklist ---------- */
  function setChecklist(name, source, { items, errors }) {
    Object.assign(S, { name, source, items, errors });
    render();
  }

  async function loadFile(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (/\.csv$/i.test(file.name)) return setChecklist(file.name, "csv", parseChecklist(decodeCsv(bytes)));
    if (!/\.pdf$/i.test(file.name)) return note("err", t("e_not_csv", { name: file.name }));
    const missing = need();
    if (missing) return note("err", esc(missing));
    busy(true, "busy_extract");
    try {
      const text = await rpc("pdfText", { bytes }, [bytes.buffer]);
      if (text.error) return note("err", esc(apiError(text)));
      const r = await postJson("/api/extract-checklist", { code: $("accessCode").value.trim(), lang: lang(), pages: text.pages });
      if (r.error) return note("err", esc(apiError(r)));
      setChecklist(file.name, "pdf", { items: r.items, errors: [] });
      note("", "");
    } finally { busy(false); }
  }

  $("btnClLoad").onclick = () => $("clInput").click();
  $("clInput").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) loadFile(f); };
  $("btnClAdd").onclick = () => {
    let n = S.items.length + 1;
    while (S.items.some((it) => it.id === `N${String(n).padStart(2, "0")}`)) n++;
    S.items.push({ id: `N${String(n).padStart(2, "0")}`, category: "", requirement: "", how_to_check: "", severity: "important" });
    S.source ||= "manual";
    render();
    $("clRows").lastElementChild?.querySelector("[data-f=requirement]")?.focus();
  };
  $("btnClCsv").onclick = () => {
    if (!S.items.length) return;
    const rows = [["id", "category", "requirement", "how_to_check", "severity"],
                  ...S.items.map((it) => [it.id, it.category, it.requirement, it.how_to_check, it.severity])];
    download(writeCsv(rows), (S.name || "checklist").replace(/\.(csv|pdf)$/i, "") + ".csv", "text/csv");
  };
  $("clRows").addEventListener("input", (e) => {
    const i = Number(e.target.closest("tr")?.dataset.i);
    const f = e.target.dataset.f;
    if (!Number.isNaN(i) && f) { S.items[i][f] = e.target.value; renderInfo(); }
  });
  $("clRows").addEventListener("click", (e) => {
    const b = e.target.closest("[data-remove]");
    if (b) { S.items.splice(Number(b.dataset.remove), 1); render(); }
  });

  function renderInfo() {
    const c = { mandatory: 0, important: 0, optional: 0 };
    S.items.forEach((it) => c[it.severity]++);
    $("clInfo").textContent = S.items.length
      ? tx("cl_info", { name: S.name || "—", n: S.items.length, m: c.mandatory, i: c.important, o: c.optional })
      : tx("cl_empty");
  }

  function render() {
    renderInfo();
    const notes = [];
    if (S.items.length) notes.push(`<div class="alert ${S.source === "pdf" ? "warn" : "ok"}">${t(S.source === "pdf" ? "cl_review_pdf" : "cl_review")}</div>`);
    if (S.errors.length) notes.push(`<div class="alert warn">${t("cl_errors")}<ul>${S.errors.map((e) => `<li>${t("cl_err_" + e.code, e)}</li>`).join("")}</ul></div>`);
    $("clNotes").innerHTML = notes.join("");
    $("clRows").innerHTML = S.items.map((it, i) => `
      <tr data-i="${i}">
        <td><input data-f="id" value="${esc(it.id)}" aria-label="${esc(t("th_id"))}"></td>
        <td><input data-f="category" value="${esc(it.category)}" aria-label="${esc(t("th_category"))}"></td>
        <td><textarea data-f="requirement" rows="2" aria-label="${esc(t("th_requirement"))}">${esc(it.requirement)}</textarea></td>
        <td><textarea data-f="how_to_check" rows="2" aria-label="${esc(t("th_how"))}">${esc(it.how_to_check)}</textarea></td>
        <td><select data-f="severity" aria-label="${esc(t("th_severity"))}">${SEVERITIES.map((s) =>
          `<option value="${s}" ${s === it.severity ? "selected" : ""}>${esc(t("sev_" + s))}</option>`).join("")}</select></td>
        <td><button class="icon-btn" data-remove="${i}" title="${esc(t("cl_remove"))}" aria-label="${esc(t("cl_remove"))}">×</button></td>
      </tr>`).join("");
    renderDocs();
  }

  /* ---------- contracts ---------- */
  function renderDocs() {
    const docs = WS.allDocs();
    for (const id of [...S.selected]) if (!WS.getDoc(id)) S.selected.delete(id);
    $("docList").innerHTML = docs.length ? docs.map((d) => {
      const o = d.check?.result.overall;
      return `<label class="doc-item"><input type="checkbox" data-doc="${d.id}" ${S.selected.has(d.id) ? "checked" : ""}>
        <span class="name">${esc(d.name)}</span><span class="muted">${t("doc_pages", { n: d.pages.length })}</span>
        <span class="light ${o || "none"}">${o ? ctx.lightLabel(o) : esc(t("not_checked"))}</span></label>`;
    }).join("") : `<p class="muted">${t("docs_empty")}</p>`;
    $("btnRun").disabled = S.running;
  }
  $("docList").addEventListener("change", (e) => {
    const id = e.target.dataset.doc;
    if (id) e.target.checked ? S.selected.add(id) : S.selected.delete(id);
  });
  WS.onChange(() => {
    // New contracts are selected by default.
    for (const d of WS.allDocs()) if (!d.check && !S.seen?.has(d.id)) S.selected.add(d.id);
    S.seen = new Set(WS.allDocs().map((d) => d.id));
    renderDocs();
  });

  /* ---------- run ---------- */
  $("btnRun").onclick = async () => {
    const items = S.items.map((it) => ({ ...it, id: it.id.trim(), requirement: it.requirement.trim() })).filter((it) => it.id && it.requirement);
    const docs = WS.allDocs().filter((d) => S.selected.has(d.id));
    const problem = need() || (!items.length && t("need_checklist")) || (!docs.length && t("need_docs"));
    if (problem) return note("err", esc(problem));
    S.running = true; renderDocs(); note("", "");
    const failures = [];
    let ok = 0, finished = 0, stop = false;
    const progress = () => { $("runStatus").textContent = tx("running", { done: finished, n: docs.length }); };
    progress();
    // Contracts are checked in parallel, a few at a time: several take about as long as one,
    // without hitting the API's rate limits.
    const queue = [...docs];
    const PARALLEL = 4;
    const worker = async () => {
      for (let d; !stop && (d = queue.shift());) {
        const r = await postJson("/api/check", { code: $("accessCode").value.trim(), lang: lang(), checklist: items, pages: d.pages });
        finished++;
        if (r.error) {
          // An error that will be the same for every contract (wrong code, no server…): report it once and stop.
          if (["bad_code", "not_configured", "network", "upstream_auth"].includes(r.error)) {
            if (!stop) failures.push("❌ " + esc(apiError(r)));
            stop = true;
          } else failures.push(t("run_failed", { name: d.name, error: apiError(r) }));
        } else {
          WS.setCheck(d.id, { checklistName: S.name || "checklist", checkedAt: new Date().toISOString(), model: r.model,
                              items, findings: r.findings, result: evaluate(items, r.findings, d.pages) });
          ok++;
        }
        progress();
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, docs.length) }, worker));
    S.running = false;
    $("runStatus").textContent = "";
    renderDocs();
    const done = ok ? `<div class="alert ok">${t("run_done", { n: ok, total: docs.length })}</div>` : "";
    const bad = failures.length ? `<div class="alert err"><ul>${failures.map((f) => `<li>${f}</li>`).join("")}</ul></div>` : "";
    $("checkReport").innerHTML = done + bad;
    if (ok) ctx.onChecked();
  };

  return { render };
}
