// Tab 3 · Dashboard: risk overview of every contract in the workspace, matrix, and detail with jump-to-quote.
import * as WS from "./workspace.js";

const ORDER = { red: 0, yellow: 1, green: 2 };

export function initDash(ctx) {
  const { $, t, tx, esc, download } = ctx;
  const S = { docId: null, focus: null, filter: "all", page: 1 };

  const dot = (c, title = "") => `<span class="dot ${c || "none"}" ${title ? `title="${esc(title)}"` : ""}></span>`;
  const light = (c) => `<span class="light ${c || "none"}">${c ? ctx.lightLabel(c) : esc(tx("light_none"))}</span>`;
  const when = (iso) => (iso ? new Date(iso).toLocaleString(ctx.lang(), { dateStyle: "medium", timeStyle: "short" }) : "");

  function render() {
    const docs = WS.allDocs();
    $("dashEmpty").hidden = !!docs.length;
    $("dash").hidden = !docs.length;
    if (!docs.length) return;
    const checked = docs.filter((d) => d.check);
    const n = (c) => checked.filter((d) => d.check.result.overall === c).length;
    $("dashTiles").innerHTML = [
      ["", docs.length, "sum_contracts"], ["red", n("red"), "sum_red"], ["yellow", n("yellow"), "sum_yellow"],
      ["green", n("green"), "sum_green"], ["", docs.length - checked.length, "sum_unchecked"],
    ].map(([c, v, k]) => `<div class="card metric"><div class="v ${c}">${v}</div><div class="l">${esc(tx(k))}</div></div>`).join("");

    const sorted = [...docs].sort((a, b) => (ORDER[a.check?.result.overall] ?? 3) - (ORDER[b.check?.result.overall] ?? 3));
    $("dashRows").innerHTML = sorted.map((d) => {
      const r = d.check?.result;
      return `<tr class="${d.id === S.docId ? "sel" : ""}">
        <td class="text">${esc(d.name)}</td>
        <td>${light(r?.overall)}</td>
        <td class="counts">${r ? `${r.counts.red} / ${r.counts.yellow} / ${r.counts.green}` : "—"}</td>
        <td class="muted">${esc(when(d.check?.checkedAt))}</td>
        <td><div class="row-actions">
          ${d.check ? `<button class="link" data-act="view" data-id="${d.id}">${esc(tx("act_view"))}</button>` : ""}
          <button class="link" data-act="pdf" data-id="${d.id}">${esc(tx("act_pdf"))}</button>
          <button class="link" data-act="json" data-id="${d.id}">${esc(tx("act_json"))}</button>
          <button class="link" data-act="remove" data-id="${d.id}">${esc(tx("act_remove"))}</button>
        </div></td></tr>`;
    }).join("");

    // Most frequent red flags across checked contracts.
    const reds = new Map();
    for (const d of checked) for (const row of d.check.result.rows) if (row.colour === "red") {
      const e = reds.get(row.id) ?? { id: row.id, req: row.requirement, n: 0 };
      e.n++; reds.set(row.id, e);
    }
    const top = [...reds.values()].sort((a, b) => b.n - a.n).slice(0, 6);
    $("topRed").innerHTML = top.length
      ? top.map((e) => `<li>${t("top_red_row", { id: e.id, req: e.req, n: e.n, total: checked.length })}</li>`).join("")
      : `<li class="muted">${esc(tx("top_red_none"))}</li>`;

    renderMatrix(sorted.filter((d) => d.check));
    renderDetail();
  }

  function renderMatrix(docs) {
    const cols = [];
    const seen = new Set();
    for (const d of docs) for (const it of d.check.items) if (!seen.has(it.id)) { seen.add(it.id); cols.push(it); }
    if (!docs.length) { $("matrix").innerHTML = `<tbody><tr><td class="muted">${esc(tx("dash_empty"))}</td></tr></tbody>`; return; }
    $("matrix").innerHTML = `<thead><tr><th></th>${cols.map((c) => `<th class="item" title="${esc(c.requirement)}">${esc(c.id)}</th>`).join("")}</tr></thead>
      <tbody>${docs.map((d) => {
        const byId = new Map(d.check.result.rows.map((r) => [r.id, r]));
        return `<tr><td>${dot(d.check.result.overall)} ${esc(d.name)}</td>${cols.map((c) => {
          const r = byId.get(c.id);
          return `<td>${r ? `<button class="cell" data-doc="${d.id}" data-item="${esc(c.id)}" aria-label="${esc(`${c.id} · ${c.requirement}: ${tx("light_" + r.colour)}`)}">${dot(r.colour, `${c.id} · ${c.requirement}: ${tx("light_" + r.colour)}`)}</button>` : ""}</td>`;
        }).join("")}</tr>`;
      }).join("")}</tbody>`;
  }

  function renderDetail() {
    const d = S.docId && WS.getDoc(S.docId);
    $("detail").hidden = !d?.check;
    if (!d?.check) return;
    const r = d.check.result;
    $("detailTitle").innerHTML = `${light(r.overall)} ${esc(d.name)}`;
    $("detailMeta").textContent = tx("detail_meta", { checklist: d.check.checklistName, date: when(d.check.checkedAt), model: d.check.model || "" });
    $("detailFilters").innerHTML = ["all", "red", "yellow", "green"].map((f) =>
      `<button class="chip ${S.filter === f ? "on" : ""}" data-filter="${f}">${f === "all" ? esc(tx("filter_all")) : `${dot(f)} ${r.counts[f]}`}</button>`).join("");
    const rows = [...r.rows].filter((x) => S.filter === "all" || x.colour === S.filter)
      .sort((a, b) => ORDER[a.colour] - ORDER[b.colour]);
    $("detailRows").innerHTML = rows.map((x) => `
      <tr class="detail-row ${x.id === S.focus ? "focus" : ""}" data-item="${esc(x.id)}">
        <td>${dot(x.colour, tx("light_" + x.colour))}</td>
        <td class="muted">${esc(x.id)}</td>
        <td>
          <div class="req">${esc(x.requirement)} <span class="muted">· ${esc(tx("sev_" + x.severity))} · ${esc(tx("finding_" + x.finding))}</span></div>
          ${x.reason ? `<div class="reason">${esc(x.reason)}</div>` : ""}
          ${x.quote ? `<div class="quote">“${esc(x.quote)}”</div>` : ""}
          ${x.flags.map((f) => `<div class="flag">${esc(tx("flag_" + f))}</div>`).join("")}
          ${x.location ? `<button class="link" data-quote="${esc(x.id)}">${esc(tx("show_quote"))} →</button>` : ""}
        </td>
      </tr>`).join("");
    $("textPage").innerHTML = d.pages.map((p) => `<option value="${p.page}">${esc(tx("text_page", { p: p.page }))}</option>`).join("");
    const focus = r.rows.find((x) => x.id === S.focus);
    renderText(d, focus?.location ?? null);
  }

  function renderText(d, loc) {
    if (loc) S.page = loc.page;
    if (!d.pages.some((p) => p.page === S.page)) S.page = d.pages[0]?.page ?? 1;
    $("textPage").value = S.page;
    const text = d.pages.find((p) => p.page === S.page)?.text ?? "";
    $("docText").innerHTML = loc && loc.page === S.page
      ? esc(text.slice(0, loc.start)) + `<mark id="hit">${esc(text.slice(loc.start, loc.end))}</mark>` + esc(text.slice(loc.end))
      : esc(text);
    const hit = document.getElementById("hit");
    if (hit) { const box = $("docText"); box.scrollTop = Math.max(0, hit.offsetTop - box.clientHeight / 3); }
    else $("docText").scrollTop = 0;
  }

  function open(docId, itemId = null) {
    S.docId = docId; S.focus = itemId; S.filter = "all";
    const d = WS.getDoc(docId);
    if (!itemId && d?.check) S.focus = [...d.check.result.rows].sort((a, b) => ORDER[a.colour] - ORDER[b.colour])[0]?.id ?? null;
    render();
    $("detail").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function llmJson(d) {
    return new TextEncoder().encode(JSON.stringify({ document: d.name, pages: d.pages, placeholders: d.placeholders, verified: true,
      engine: `dRisk ${__APP_VERSION__} / MuPDF ${__MUPDF_VERSION__}` }, null, 2) + "\n");
  }

  $("dashRows").addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const d = WS.getDoc(b.dataset.id);
    if (!d) return;
    const stem = d.name.replace(/\.pdf$/i, "");
    if (b.dataset.act === "view") open(d.id);
    if (b.dataset.act === "pdf") download(d.pdf, d.name, "application/pdf");
    if (b.dataset.act === "json") download(llmJson(d), stem + tx("llm_suffix") + ".json", "application/json");
    if (b.dataset.act === "remove" && confirm(tx("confirm_remove", { name: d.name }))) {
      if (S.docId === d.id) S.docId = null;
      WS.removeDoc(d.id);
    }
  });
  $("matrix").addEventListener("click", (e) => {
    const c = e.target.closest(".cell");
    if (c) open(c.dataset.doc, c.dataset.item);
  });
  $("detailFilters").addEventListener("click", (e) => {
    const c = e.target.closest("[data-filter]");
    if (c) { S.filter = c.dataset.filter; renderDetail(); }
  });
  $("detailRows").addEventListener("click", (e) => {
    const row = e.target.closest("[data-item]");
    if (!row) return;
    S.focus = row.dataset.item;
    renderDetail();
  });
  $("textPage").onchange = () => {
    S.page = Number($("textPage").value);
    const d = WS.getDoc(S.docId);
    const focus = d?.check.result.rows.find((x) => x.id === S.focus);
    renderText(d, focus?.location?.page === S.page ? focus.location : null);
  };
  $("btnReport").onclick = () => {
    const d = WS.getDoc(S.docId);
    if (!d?.check) return;
    const r = d.check.result;
    const report = {
      document: d.name, checklist: d.check.checklistName, checked_at: d.check.checkedAt, model: d.check.model,
      overall: r.overall, counts: r.counts,
      items: r.rows.map((x) => ({ id: x.id, category: x.category, requirement: x.requirement, severity: x.severity, finding: x.finding,
        light: x.colour, reason: x.reason, exact_quote: x.quote, page: x.location?.page ?? null, flags: x.flags })),
      engine: `dRisk ${__APP_VERSION__}`,
    };
    const name = d.name.replace(/\.pdf$/i, "") + "_report.json";
    download(new TextEncoder().encode(JSON.stringify(report, null, 2) + "\n"), name, "application/json");
  };

  WS.onChange(render);
  return { render, open };
}
