// "Reporting (demo)" tab: what step 3 could become once checks are stored, shown with SIMULATED data.
// Everything runs in the browser; the generator, the metrics and d3 load only when the tab is first opened.
import { parseChecklist } from "./checklist.js";

const REFRESH_MS = 5 * 60_000;      // regenerate on opening the tab if the data is older than this

export function initReport(ctx) {
  const { $, t, tx, esc } = ctx;
  const S = { mods: null, checks: null, at: 0, visible: false };

  async function modules() {
    S.mods ??= Promise.all([import("./mockdata.js"), import("./report-metrics.js"), import("./report-charts.js"),
                            import("../sample/5-checklist-to-assess.csv?raw")])
      .then(([mock, M, C, csv]) => ({ mock, M, C, saleItems: parseChecklist(csv.default.replace(/^\uFEFF/, "")).items }));
    return S.mods;
  }

  /** Called when the tab is opened. */
  async function open() {
    S.visible = true;
    if (!S.checks) $("rpRoot").innerHTML = `<p class="muted">${esc(tx("rp_loading"))}</p>`;
    const mods = await modules();
    if (!S.checks || Date.now() - S.at > REFRESH_MS) {
      S.checks = mods.mock.generateChecks({ saleItems: mods.saleItems, until: new Date() });
      S.at = Date.now();
    }
    render();
  }
  function hide() { S.visible = false; }

  // Signed change, coloured by whether it is good: lower red share, cost and time are improvements; volume is neutral.
  const delta = (F, v, unit, neutral = false) => {
    if (v == null) return `<span class="rp-flat">—</span>`;
    const cls = neutral || Math.abs(v) < 0.05 ? "rp-flat" : v < 0 ? "rp-good" : "rp-bad";
    return `<span class="${cls}">${esc(F.signed(v, unit))}</span>`;
  };

  function render() {
    if (!S.visible || !S.checks) return;
    S.mods.then(({ M, C }) => {
      const F = C.formatters(ctx.lang());
      const checks = S.checks;
      const per = M.periods(checks);
      const ytd = per[3];
      const window = (p) => {
        const a = new Date(p.from), b = new Date(p.to);
        return F.fullDate(a) === F.fullDate(b) ? F.fullDate(a) : `${F.dayMonth(a)} – ${F.fullDate(b)}`;
      };
      const takeaway = t("rp_takeaway", { n: "§n", p: "§p", d: "§d" })
        .replace("§n", `<b>${esc(F.int(ytd.checks))}</b>`).replace("§p", `<b>${esc(ytd.redShare == null ? "—" : F.pct(ytd.redShare))}</b>`)
        .replace("§d", `<b>${delta(F, ytd.redShareChangePp, "pp")}</b>`);
      const card = (p) => `
        <article class="card rp-card">
          <h3><span>${esc(tx("rp_" + p.period))}</span><span class="rp-tag">${p.period}</span></h3>
          <p class="rp-window">${esc(window(p))}</p>
          <p class="rp-big"><span>${esc(F.int(p.checks))}</span> <span class="muted">${esc(tx("rp_checks_unit"))}</span></p>
          <p class="rp-vs">${delta(F, p.checksChangePct, "%", true)} ${esc(tx("rp_vs_" + p.period))}</p>
          <dl class="rp-mini">
            <div><dt>${esc(tx("rp_red_share"))}</dt><dd>${p.redShare == null ? "—" : esc(F.pct(p.redShare))} ${delta(F, p.redShareChangePp, "pp")}</dd></div>
            <div><dt>${esc(tx("rp_avg_cost"))}</dt><dd>${p.avgCost == null ? "—" : esc(F.usd(p.avgCost))} ${delta(F, p.avgCostChangePct, "%")}</dd></div>
            <div><dt>${esc(tx("rp_avg_time"))}</dt><dd>${p.avgTime == null ? "—" : esc(F.sec(p.avgTime))} ${delta(F, p.avgTimeChangePct, "%")}</dd></div>
          </dl>
        </article>`;
      const legend = ["red", "yellow", "green"].map((c) => `<span><i class="rp-sw ${c}"></i>${esc(tx("rp_" + c))} · ${esc(tx("light_" + c))}</span>`).join("");
      const type = (k) => esc(ctx.has("rp_type_" + k) ? tx("rp_type_" + k) : k);
      const types = M.byType(checks).map((r) => `<tr>
          <td>${type(r.contractType)}</td><td class="muted">${esc(r.checklist)}</td><td class="num">${esc(F.int(r.checks))}</td>
          <td class="num">${esc(F.pct(r.redShare))}</td><td class="num">${delta(F, r.redShareChangePp, "pp")}</td>
          <td class="num">${esc(F.usd(r.avgCost))}</td><td class="num">${esc(F.sec(r.avgTime))}</td></tr>`).join("");
      const items = M.topItems(checks).map((r) => `<tr>
          <td>${type(r.contractType)}</td><td>${esc(r.itemId)}</td><td>${esc(r.requirement)}</td>
          <td><span class="rp-pill ${r.severity}">${esc(tx("sev_" + r.severity))}</span></td>
          <td class="num">${esc(F.int(r.checks))}</td><td class="num">${esc(F.pct(r.redRate))}</td></tr>`).join("");

      $("rpRoot").innerHTML = `
        <div class="rp-banner">${esc(tx("rp_banner"))}</div>
        <header class="rp-head">
          <h1>${esc(tx("rp_title"))}</h1>
          <p class="rp-takeaway">${takeaway}</p>
          <p class="muted">${esc(tx("rp_asof", { date: F.dateTime(new Date(ytd.to)) }))}</p>
        </header>
        <section>
          <h2>${esc(tx("rp_periods_h"))}</h2>
          <div class="rp-cards">${per.map(card).join("")}</div>
          <p class="rp-note">${esc(tx("rp_delta_note"))}</p>
        </section>
        <section class="card">
          <h2>${esc(tx("rp_weekly_h"))}</h2>
          <div class="rp-legend">${legend}</div>
          <div class="rp-chart" id="rpWeekly"></div>
          <p class="rp-note">${esc(tx("rp_weekly_note"))}</p>
        </section>
        <div class="rp-grid">
          <section class="card"><h2>${esc(tx("rp_yoy_h"))}</h2><div class="rp-chart" id="rpYoy"></div></section>
          <section class="card"><h2>${esc(tx("rp_cat_h"))}</h2><p class="rp-note">${esc(tx("rp_cat_note"))}</p><div class="rp-chart" id="rpCat"></div></section>
        </div>
        <section class="card">
          <h2>${esc(tx("rp_types_h"))}</h2>
          <div class="tablewrap"><table><thead><tr>
            <th>${esc(tx("rp_th_type"))}</th><th>${esc(tx("rp_th_checklist"))}</th><th class="num">${esc(tx("rp_th_checks"))}</th>
            <th class="num">${esc(tx("rp_th_red"))}</th><th class="num">${esc(tx("rp_th_vs"))}</th>
            <th class="num">${esc(tx("rp_th_cost"))}</th><th class="num">${esc(tx("rp_th_time"))}</th>
          </tr></thead><tbody>${types}</tbody></table></div>
        </section>
        <div class="rp-grid">
          <section class="card"><h2>${esc(tx("rp_cost_h"))}</h2><div class="rp-chart" id="rpCost"></div></section>
          <section class="card"><h2>${esc(tx("rp_time_h"))}</h2><div class="rp-chart" id="rpTime"></div></section>
        </div>
        <section class="card">
          <h2>${esc(tx("rp_items_h"))}</h2>
          <p class="rp-note">${esc(tx("rp_items_note"))}</p>
          <div class="tablewrap"><table><thead><tr>
            <th>${esc(tx("rp_th_type"))}</th><th>${esc(tx("rp_th_item"))}</th><th>${esc(tx("th_requirement"))}</th>
            <th>${esc(tx("th_severity"))}</th><th class="num">${esc(tx("rp_th_checks"))}</th><th class="num">${esc(tx("rp_th_redrate"))}</th>
          </tr></thead><tbody>${items}</tbody></table></div>
        </section>
        <details class="rp-about">
          <summary>${esc(tx("rp_about_h"))}</summary>
          <ul>${[1, 2, 3, 4].map((i) => `<li>${esc(tx("rp_about_" + i))}</li>`).join("")}</ul>
        </details>`;
      drawCharts();
    });
  }

  function drawCharts() {
    if (!S.visible || !S.checks || !$("rpWeekly")) return;
    S.mods.then(({ M, C }) => {
      const F = C.formatters(ctx.lang());
      const w = (key, params) => tx(key, params);
      const months = M.monthly(S.checks);
      C.weeklyChart($("rpWeekly"), M.weekly(S.checks), F, w);
      const years = [...new Set(months.map((r) => r.year))].sort().slice(-2);
      C.lineChart($("rpYoy"), years.map((yr, i) => {
        const current = i === years.length - 1;
        return { label: yr, color: current ? "var(--rp-accent)" : "var(--rp-muted)", width: current ? 2.5 : 1.5, tipFmt: (v) => F.pct(v),
                 rows: months.filter((r) => r.year === yr).map((r) => ({ x: r.month.slice(5, 7), v: r.redShare })) };
      }), { fmt: (v) => F.pct(v, ".0f"), xFmt: (k) => F.month(+k - 1), xTicks: (k) => +k % 2 === 1, aria: w("rp_aria_yoy", { a: years.at(-1), b: years[0] }) });
      C.categoriesChart($("rpCat"), M.categories(S.checks), F, w);
      const monthTick = (k) => ["01", "04", "07", "10"].includes(k.slice(5, 7));
      const monthFmt = (k) => F.monthYear(new Date(k + "-01T00:00:00Z"));
      C.lineChart($("rpCost"), [{ label: tx("rp_th_cost"), color: "var(--rp-accent)", rows: months.map((r) => ({ x: r.month, v: r.avgCost })) }],
        { fmt: (v) => F.usd(v), xFmt: monthFmt, xTicks: monthTick, yZero: false, aria: w("rp_aria_cost") });
      C.lineChart($("rpTime"), [{ label: tx("rp_th_time"), color: "var(--rp-accent)", tipFmt: (v) => F.sec(v),
        rows: months.map((r) => ({ x: r.month, v: r.avgTime })) }],
        { fmt: (v) => F.sec(v, ".0f"), xFmt: monthFmt, xTicks: monthTick, yZero: false, aria: w("rp_aria_time") });
    });
  }

  // Charts follow the panel's width.
  let lastWidth = 0, timer;
  new ResizeObserver(([e]) => {
    const width = Math.round(e.contentRect.width);
    if (!width || width === lastWidth) return;
    lastWidth = width;
    clearTimeout(timer);
    timer = setTimeout(drawCharts, 120);
  }).observe($("tab-report"));

  return { open, hide, render };
}
