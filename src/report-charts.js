// Charts and number formats for the "Reporting (demo)" tab. Loaded only when that tab is opened (it brings d3).
import { axisBottom, axisLeft, create, extent, formatLocale, line, max, min, scaleBand, scaleLinear, scalePoint, stack,
         timeFormatLocale, utcFormat } from "d3";

const SHORT_MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  ca: ["gen.", "febr.", "març", "abr.", "maig", "juny", "jul.", "ag.", "set.", "oct.", "nov.", "des."],
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"],
};
const LOCALES = {
  ca: { days: ["diumenge", "dilluns", "dimarts", "dimecres", "dijous", "divendres", "dissabte"], shortDays: ["dg.", "dl.", "dt.", "dc.", "dj.", "dv.", "ds."],
        months: ["gener", "febrer", "març", "abril", "maig", "juny", "juliol", "agost", "setembre", "octubre", "novembre", "desembre"] },
  es: { days: ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"], shortDays: ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"],
        months: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"] },
};

/** Number and date formats for the interface language: 1,234.5 and $0.142 in English; 1.234,5 and 0,142 $ in Catalan and Spanish. */
export function formatters(lang) {
  const en = lang === "en";
  const nl = formatLocale(en ? { decimal: ".", thousands: ",", grouping: [3], currency: ["$", ""] }
                             : { decimal: ",", thousands: ".", grouping: [3], currency: ["", " $"] });
  const tl = en ? null : timeFormatLocale({ dateTime: "%x, %X", date: "%d/%m/%Y", time: "%H:%M:%S", periods: ["AM", "PM"],
                                             ...LOCALES[lang], shortMonths: SHORT_MONTHS[lang] });
  const utc = (spec) => (tl ? tl.utcFormat(spec) : utcFormat(spec));
  const sp = en ? "" : " ";
  const F = {
    int: nl.format(","),
    pct: (v, spec = ".1f") => nl.format(spec)(v) + sp + "%",
    usd: nl.format("$.3f"),
    sec: (v, spec = ".1f") => nl.format(spec)(v) + " s",
    signed: (v, unit) => nl.format("+.1f")(v) + (unit === "pp" ? " pp" : sp + "%"),
    month: (i) => SHORT_MONTHS[lang][i],
    monthYear: (t) => SHORT_MONTHS[lang][t.getUTCMonth()] + " " + t.getUTCFullYear(),
    dayMonth: utc("%-d %b"),
    fullDate: utc("%-d %b %Y"),
    dateTime: utc("%-d %b %Y, %H:%M"),
  };
  return F;
}

const COLOUR = { red: "var(--rp-red)", yellow: "var(--rp-yellow)", green: "var(--rp-green)" };

/* ---------- tooltip kept inside the chart's box ---------- */
function tooltip(box) {
  const t = document.createElement("div");
  t.className = "rp-tip";
  t.hidden = true;
  box.append(t);
  return {
    show(lines, x, y) {
      t.replaceChildren(...lines.map(([label, value]) => {
        const div = document.createElement("div");
        if (label) { const b = document.createElement("b"); b.textContent = label; div.append(b, " "); }
        div.append(value);
        return div;
      }));
      t.hidden = false;
      t.style.left = Math.max(0, Math.min(box.clientWidth - t.offsetWidth, x - t.offsetWidth / 2)) + "px";
      t.style.top = Math.max(0, y - t.offsetHeight - 10) + "px";
    },
    hide() { t.hidden = true; },
  };
}
function mount(el, svg) {
  const box = document.createElement("div");
  box.className = "rp-box";
  box.append(svg.node());
  el.replaceChildren(box);
  return tooltip(box);
}
const gridLeft = (svg, y, x0, width, fmt) => svg.append("g").attr("transform", `translate(${x0},0)`)
  .call(axisLeft(y).ticks(4).tickSize(-width).tickPadding(6).tickFormat(fmt)).call((g) => g.select(".domain").remove());

/* ---------- checks per week, stacked by light ---------- */
export function weeklyChart(el, rows, F, w) {
  if (!rows.length) return el.replaceChildren();
  const W = Math.max(280, el.clientWidth), H = 240, m = { t: 8, r: 4, b: 24, l: 36 };
  const day = (k) => new Date(k + "T00:00:00Z");
  const x = scaleBand().domain(rows.map((r) => r.week)).range([m.l, W - m.r]).paddingInner(0.18);
  const y = scaleLinear().domain([0, max(rows, (r) => r.checks)]).nice().range([H - m.b, m.t]);
  const svg = create("svg").attr("width", W).attr("height", H).attr("role", "img")
    .attr("aria-label", w("rp_aria_weekly", { a: F.fullDate(day(rows[0].week)), b: F.fullDate(day(rows.at(-1).week)) }));
  gridLeft(svg, y, m.l, W - m.l - m.r, F.int);
  const quarters = rows.filter((r, i) => (i === 0 || r.week.slice(0, 7) !== rows[i - 1].week.slice(0, 7)) && ["01", "04", "07", "10"].includes(r.week.slice(5, 7)));
  svg.append("g").attr("transform", `translate(0,${H - m.b})`)
    .call(axisBottom(x).tickValues(quarters.map((r) => r.week)).tickSize(3)
      .tickFormat((k) => { const t = day(k); return t.getUTCMonth() === 0 ? F.monthYear(t) : F.month(t.getUTCMonth()); }));
  const last = rows.at(-1).week;
  svg.append("g").selectAll("g").data(stack().keys(["red", "yellow", "green"])(rows)).join("g")
    .style("fill", (s) => COLOUR[s.key])
    .selectAll("rect").data((s) => s).join("rect")
    .attr("x", (p) => x(p.data.week)).attr("width", x.bandwidth())
    .attr("y", (p) => y(p[1])).attr("height", (p) => Math.max(0, y(p[0]) - y(p[1])))
    .style("opacity", (p) => (p.data.week === last ? 0.45 : 1));
  const tip = mount(el, svg);
  svg.append("g").selectAll("rect").data(rows).join("rect")
    .attr("x", (r) => x(r.week) - (x.step() - x.bandwidth()) / 2).attr("width", x.step())
    .attr("y", m.t).attr("height", H - m.b - m.t).style("fill", "transparent")
    .on("pointerenter pointermove", (ev, r) => tip.show([
      [w("rp_week_of"), F.fullDate(day(r.week)) + (r.week === last ? w("rp_in_progress") : "")],
      [w("rp_checks"), F.int(r.checks)],
      [w("rp_red"), `${F.int(r.red)} (${F.pct(r.redShare)})`], [w("rp_yellow"), F.int(r.yellow)], [w("rp_green"), F.int(r.green)],
    ], x(r.week) + x.bandwidth() / 2, y(r.checks)))
    .on("pointerleave", () => tip.hide());
}

/* ---------- line charts: series = [{label, color, width?, rows: [{x, v}], tipFmt?}] ---------- */
export function lineChart(el, series, { fmt, xFmt, xTicks, yZero = true, aria }) {
  const all = series.flatMap((s) => s.rows);
  if (!all.length) return el.replaceChildren();
  const W = Math.max(260, el.clientWidth), H = 220, m = { t: 12, r: 12, b: 24, l: 52 };
  const xs = [...new Set(all.map((r) => r.x))].sort();
  const x = scalePoint().domain(xs).range([m.l, W - m.r]).padding(0.2);
  const [lo, hi] = extent(all, (r) => r.v);
  const y = scaleLinear().domain(yZero ? [0, hi] : [lo * 0.9, hi * 1.05]).nice().range([H - m.b, m.t]);
  const svg = create("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", aria);
  gridLeft(svg, y, m.l, W - m.l - m.r, fmt);
  svg.append("g").attr("transform", `translate(0,${H - m.b})`)
    .call(axisBottom(x).tickValues(xTicks ? xs.filter(xTicks) : xs).tickSize(3).tickFormat(xFmt));
  for (const s of series) {
    svg.append("path").datum(s.rows).attr("d", line().x((r) => x(r.x)).y((r) => y(r.v)))
      .style("fill", "none").style("stroke", s.color).style("stroke-width", s.width ?? 2);
    const end = s.rows.at(-1);
    svg.append("circle").attr("cx", x(end.x)).attr("cy", y(end.v)).attr("r", 3.5).style("fill", s.color);
  }
  const tip = mount(el, svg);
  const step = xs.length > 1 ? x.step() : W;
  svg.append("g").selectAll("rect").data(xs).join("rect")
    .attr("x", (k) => x(k) - step / 2).attr("width", step).attr("y", m.t).attr("height", H - m.b - m.t).style("fill", "transparent")
    .on("pointerenter pointermove", (ev, k) => {
      const here = series.map((s) => [s, s.rows.find((r) => r.x === k)]).filter(([, r]) => r);
      tip.show([["", xFmt(k)], ...here.map(([s, r]) => [s.label, (s.tipFmt ?? fmt)(r.v)])], x(k), min(here, ([, r]) => y(r.v)));
    })
    .on("pointerleave", () => tip.hide());
  if (series.length > 1) {
    const legend = document.createElement("div");
    legend.className = "rp-legend";
    for (const s of series) {
      const span = document.createElement("span"), sw = document.createElement("i");
      sw.className = "rp-sw";
      sw.style.background = s.color;
      span.append(sw, s.label);
      legend.append(span);
    }
    el.prepend(legend);
  }
}

/* ---------- categories: dot (this year) and ring (last year) ---------- */
export function categoriesChart(el, rows, F, w) {
  if (!rows.length) return el.replaceChildren();
  const W = Math.max(260, el.clientWidth), rowH = 24, m = { t: 6, r: 58, b: 22 };
  const svg = create("svg").attr("width", W).attr("role", "img").attr("aria-label", w("rp_aria_cat", { a: rows[0].year, b: rows[0].prevYear }));
  el.replaceChildren(svg.node());                 // in the page, so label widths can be measured
  const labels = svg.append("g").selectAll("text").data(rows).join("text").attr("class", "rp-label").text((r) => r.category);
  const l = max(labels.nodes(), (n) => n.getComputedTextLength()) + 12;
  const H = m.t + rows.length * rowH + m.b;
  svg.attr("height", H);
  const y = scaleBand().domain(rows.map((r) => r.category)).range([m.t, H - m.b]);
  const x = scaleLinear().domain([0, max(rows, (r) => Math.max(r.redRate, r.prevRedRate ?? 0))]).nice().range([l, W - m.r]);
  labels.attr("x", l - 10).attr("y", (r) => y(r.category) + y.bandwidth() / 2).attr("dy", "0.35em").attr("text-anchor", "end");
  svg.append("g").attr("transform", `translate(0,${H - m.b})`)
    .call(axisBottom(x).ticks(4).tickSize(-(H - m.b - m.t)).tickFormat((v) => F.pct(v, ".0f"))).call((g) => g.select(".domain").remove());
  const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", (r) => `translate(0,${y(r.category) + y.bandwidth() / 2})`);
  const prev = (r) => x(r.prevRedRate ?? r.redRate);
  g.append("line").attr("x1", prev).attr("x2", (r) => x(r.redRate)).style("stroke", "var(--rp-muted)").style("stroke-width", 2);
  g.append("circle").attr("cx", prev).attr("r", 4).style("fill", "var(--surface)").style("stroke", "var(--rp-muted)").style("stroke-width", 1.5);
  g.append("circle").attr("cx", (r) => x(r.redRate)).attr("r", 5).style("fill", "var(--rp-accent)");
  g.append("text").attr("class", "rp-label").attr("x", (r) => Math.max(x(r.redRate), prev(r)) + 9).attr("dy", "0.35em").text((r) => F.pct(r.redRate));
  const tip = mount(el, svg);
  g.append("rect").attr("x", 0).attr("width", W).attr("y", -y.bandwidth() / 2).attr("height", y.bandwidth()).style("fill", "transparent")
    .on("pointerenter pointermove", (ev, r) => tip.show([
      ["", r.category],
      [`${r.year} ${w("rp_to_date")}`, w("rp_of_results", { p: F.pct(r.redRate), n: F.int(r.results) })],
      [r.prevYear, r.prevRedRate == null ? "—" : F.pct(r.prevRedRate)],
    ], x(r.redRate), y(r.category)))
    .on("pointerleave", () => tip.hide());
}
