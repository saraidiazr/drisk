// Reporting (demo): simulated data generator, period maths and translations.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseChecklist } from "../src/checklist.js";
import { decodeCsv } from "../src/csv.js";
import { generateChecks } from "../src/mockdata.js";
import { byType, categories, monthly, periods, periodSpans, shiftMonths, topItems, weekly } from "../src/report-metrics.js";
import { REPORT } from "../src/i18n-report.js";

const saleItems = parseChecklist(decodeCsv(fs.readFileSync(new URL("../sample/5-checklist-to-assess.csv", import.meta.url)))).items;
const UNTIL = new Date("2026-12-14T17:00:00Z");
const checks = generateChecks({ saleItems, until: UNTIL });

test("mock data: deterministic, about two years, consistent lights", () => {
  assert.deepEqual(generateChecks({ saleItems, until: UNTIL }), checks);
  assert.ok(checks.length > 4500 && checks.length < 6000, `got ${checks.length}`);
  assert.equal(checks[0].checkedAt.slice(0, 10) >= "2025-01-01", true);
  assert.ok(checks.every((c) => Date.parse(c.checkedAt) <= UNTIL.getTime()));
  for (const c of checks.slice(0, 300)) {
    const n = { red: 0, yellow: 0, green: 0 };
    c.items.forEach((i) => n[i.colour]++);
    assert.deepEqual(c.counts, n);
    assert.equal(c.overall, n.red ? "red" : n.yellow ? "yellow" : "green");
    assert.equal(JSON.stringify(c).includes("Fernández"), false);   // no sample names, only metrics
  }
  // A later end time only adds checks: past days never change.
  const later = generateChecks({ saleItems, until: new Date("2026-12-15T12:00:00Z") });
  assert.deepEqual(later.slice(0, checks.length), checks);
  assert.ok(later.length > checks.length);
});

test("period spans: weeks start on Monday, months clamp, years compare to the same point", () => {
  const mon = Date.parse("2026-12-14T17:00:00Z");   // a Monday
  const [dtd, wtd, mtd, ytd] = periodSpans(mon);
  assert.equal(dtd.from, Date.parse("2026-12-14T00:00:00Z"));
  assert.equal(wtd.from, dtd.from);
  assert.equal(wtd.prevFrom, Date.parse("2026-12-07T00:00:00Z"));
  assert.equal(mtd.prevFrom, Date.parse("2026-11-01T00:00:00Z"));
  assert.equal(mtd.prevTo, Date.parse("2026-11-14T17:00:00Z"));
  assert.equal(ytd.prevFrom, Date.parse("2025-01-01T00:00:00Z"));
  assert.equal(ytd.prevTo, Date.parse("2025-12-14T17:00:00Z"));
  assert.equal(periodSpans(Date.parse("2026-12-17T09:00:00Z"))[1].from, Date.parse("2026-12-14T00:00:00Z"));   // Thursday → Monday
  assert.equal(shiftMonths(Date.parse("2026-03-31T10:00:00Z"), -1), Date.parse("2026-02-28T10:00:00Z"));
});

test("period metrics on a hand-made set", () => {
  const c = (at, overall, costUsd, durationS) => ({ checkedAt: at, overall, costUsd, durationS, contractType: "Sale", checklist: { name: "X" }, items: [] });
  const set = [
    c("2026-12-07T10:00:00Z", "red", 0.1, 20),      // last Monday: the comparison for today
    c("2026-12-14T09:00:00Z", "red", 0.2, 30),
    c("2026-12-14T10:00:00Z", "green", 0.1, 10),
  ];
  const dtd = periods(set, Date.parse("2026-12-14T17:00:00Z"))[0];
  assert.deepEqual([dtd.checks, dtd.prevChecks, dtd.checksChangePct], [2, 1, 100]);
  assert.deepEqual([dtd.redShare, dtd.redShareChangePp], [50, -50]);
  assert.deepEqual([dtd.avgCost, dtd.avgCostChangePct, dtd.avgTime, dtd.avgTimeChangePct], [0.15, 50, 20, 0]);
});

test("aggregates over the mock data add up", () => {
  const w = weekly(checks), m = monthly(checks);
  assert.equal(w.reduce((s, r) => s + r.checks, 0), checks.length);
  assert.equal(m.reduce((s, r) => s + r.checks, 0), checks.length);
  assert.ok(w.every((r) => r.red + r.yellow + r.green === r.checks));
  const ytd = periods(checks)[3];
  assert.equal(byType(checks).reduce((s, r) => s + r.checks, 0), ytd.checks);
  assert.ok(ytd.redShareChangePp < 0, "the simulated contracts improve year on year");
  const cats = categories(checks);
  assert.ok(cats.length >= 10 && cats.every((r) => r.redRate >= 0 && r.redRate <= 100));
  const top = topItems(checks);
  assert.equal(top.length, 10);
  assert.ok(top.every((r, i) => r.checks >= 50 && (i === 0 || top[i - 1].redRate >= r.redRate)));
});

test("reporting texts have the same keys in every language", () => {
  const keys = (l) => Object.keys(REPORT[l]).sort();
  assert.deepEqual(keys("ca"), keys("en"));
  assert.deepEqual(keys("es"), keys("en"));
});
