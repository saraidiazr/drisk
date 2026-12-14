// Reporting metrics over stored checks (today: the simulated ones from mockdata.js). Pure functions, no DOM.
const DAY = 864e5;
const round = (v, k = 1) => (v == null || Number.isNaN(v) ? null : Math.round(v * 10 ** k) / 10 ** k);
const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const redShare = (cs) => (cs.length ? (100 * cs.filter((c) => c.overall === "red").length) / cs.length : null);
const change = (c, p) => (c != null && p ? round((100 * (c - p)) / p) : null);

/** Same day-of-month and time k months later (clamped to the month's last day). */
export function shiftMonths(t, k) {
  const d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth() + k;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Date.UTC(y, m, Math.min(d.getUTCDate(), last), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds());
}

/** Start of each period to date (UTC; weeks start on Monday) and the same span one week, week, month or year earlier. */
export function periodSpans(now) {
  const A = new Date(now);
  const day = Date.UTC(A.getUTCFullYear(), A.getUTCMonth(), A.getUTCDate());
  const week = day - ((A.getUTCDay() + 6) % 7) * DAY;
  const month = Date.UTC(A.getUTCFullYear(), A.getUTCMonth(), 1);
  const year = Date.UTC(A.getUTCFullYear(), 0, 1);
  return [
    { period: "DTD", from: day, to: now, prevFrom: day - 7 * DAY, prevTo: now - 7 * DAY },
    { period: "WTD", from: week, to: now, prevFrom: week - 7 * DAY, prevTo: now - 7 * DAY },
    { period: "MTD", from: month, to: now, prevFrom: shiftMonths(month, -1), prevTo: shiftMonths(now, -1) },
    { period: "YTD", from: year, to: now, prevFrom: Date.UTC(A.getUTCFullYear() - 1, 0, 1), prevTo: shiftMonths(now, -12) },
  ];
}

const within = (checks, a, b) => checks.filter((c) => { const t = Date.parse(c.checkedAt); return t >= a && t <= b; });
function stats(cs) {
  return { n: cs.length, red: redShare(cs), cost: mean(cs.map((c) => c.costUsd)), dur: mean(cs.map((c) => c.durationS)) };
}

/** DTD, WTD, MTD and YTD: checks, red share, average cost and time, and their change. `now` defaults to the latest check. */
export function periods(checks, now = Math.max(...checks.map((c) => Date.parse(c.checkedAt)))) {
  return periodSpans(now).map((s) => {
    const c = stats(within(checks, s.from, s.to)), p = stats(within(checks, s.prevFrom, s.prevTo));
    return {
      period: s.period, from: s.from, to: s.to,
      checks: c.n, prevChecks: p.n, checksChangePct: change(c.n, p.n),
      redShare: round(c.red), redShareChangePp: c.red != null && p.red != null ? round(c.red - p.red) : null,
      avgCost: round(c.cost, 3), avgCostChangePct: change(c.cost, p.cost),
      avgTime: round(c.dur), avgTimeChangePct: change(c.dur, p.dur),
    };
  });
}

/** Checks per week (Monday, UTC) by overall light. */
export function weekly(checks) {
  const m = new Map();
  for (const c of checks) {
    const t = new Date(c.checkedAt);
    const week = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) - ((t.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
    if (!m.has(week)) m.set(week, { week, checks: 0, red: 0, yellow: 0, green: 0 });
    const w = m.get(week);
    w.checks++; w[c.overall]++;
  }
  return [...m.values()].sort((a, b) => (a.week < b.week ? -1 : 1)).map((w) => ({ ...w, redShare: round((100 * w.red) / w.checks) }));
}

/** Per calendar month: checks, red share, average cost and time. */
export function monthly(checks) {
  const m = new Map();
  for (const c of checks) {
    const month = c.checkedAt.slice(0, 7);
    if (!m.has(month)) m.set(month, []);
    m.get(month).push(c);
  }
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([month, cs]) => ({
    month, year: month.slice(0, 4), checks: cs.length, redShare: round(redShare(cs)),
    avgCost: round(mean(cs.map((c) => c.costUsd)), 3), avgTime: round(mean(cs.map((c) => c.durationS))),
  }));
}

/** Per contract type, this year to date against the same point last year. */
export function byType(checks, now = Math.max(...checks.map((c) => Date.parse(c.checkedAt)))) {
  const ytd = periodSpans(now)[3];
  const cur = within(checks, ytd.from, ytd.to), prev = within(checks, ytd.prevFrom, ytd.prevTo);
  const types = [...new Set(cur.map((c) => c.contractType))];
  return types.map((type) => {
    const c = cur.filter((x) => x.contractType === type), p = prev.filter((x) => x.contractType === type);
    const rc = redShare(c), rp = redShare(p);
    return {
      contractType: type, checklist: c[0].checklist.name, checks: c.length, redShare: round(rc),
      redShareChangePp: rc != null && rp != null ? round(rc - rp) : null,
      avgCost: round(mean(c.map((x) => x.costUsd)), 3), avgTime: round(mean(c.map((x) => x.durationS))),
    };
  }).sort((a, b) => b.checks - a.checks);
}

/** Share of item results that were red, per checklist category: this calendar year against all of last year. */
export function categories(checks) {
  const years = [...new Set(checks.map((c) => c.checkedAt.slice(0, 4)))].sort();
  const cur = years.at(-1), prev = years.at(-2);
  const m = new Map();
  for (const c of checks) {
    const y = c.checkedAt.slice(0, 4);
    if (y !== cur && y !== prev) continue;
    for (const it of c.items) {
      if (!m.has(it.category)) m.set(it.category, { n: 0, red: 0, pn: 0, pred: 0 });
      const x = m.get(it.category);
      if (y === cur) { x.n++; x.red += it.colour === "red" ? 1 : 0; } else { x.pn++; x.pred += it.colour === "red" ? 1 : 0; }
    }
  }
  return [...m.entries()].filter(([, x]) => x.n > 0).map(([category, x]) => ({
    category, year: cur, results: x.n, redRate: round((100 * x.red) / x.n),
    prevYear: prev ?? null, prevRedRate: x.pn ? round((100 * x.pred) / x.pn) : null,
  })).sort((a, b) => b.redRate - a.redRate);
}

/** Items checked at least `min` times this calendar year, ranked by how often they were red. */
export function topItems(checks, { min = 50, limit = 10 } = {}) {
  const cur = checks.reduce((y, c) => (c.checkedAt.slice(0, 4) > y ? c.checkedAt.slice(0, 4) : y), "");
  const m = new Map();
  for (const c of checks) {
    if (c.checkedAt.slice(0, 4) !== cur) continue;
    for (const it of c.items) {
      const key = c.contractType + ":" + it.id;
      if (!m.has(key)) m.set(key, { key, contractType: c.contractType, itemId: it.id, requirement: it.requirement, severity: it.severity, checks: 0, red: 0 });
      const x = m.get(key);
      x.checks++; x.red += it.colour === "red" ? 1 : 0;
    }
  }
  return [...m.values()].filter((x) => x.checks >= min)
    .map(({ red, ...x }) => ({ ...x, redRate: round((100 * red) / x.checks) }))
    .sort((a, b) => b.redRate - a.redRate).slice(0, limit);
}
