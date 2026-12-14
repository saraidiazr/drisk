// MOCK reporting data for dRisk, written to files: about two years of fictional checklist checks.
// The generator itself is src/mockdata.js, shared with the app's "Reporting (demo)" tab.
// Deterministic: the same --seed and --until always give the same files.
//
//   node tools/mock-data/generate.mjs [--until 2026-12-14T17:00:00Z] [--seed 42]
//
// Writes to tools/mock-data/out/:
//   checks.csv                 one row per check (for dashboards)
//   item-results-monthly.csv   per month × checklist item: how many checks were red / yellow / green
//   checks.jsonl               one document per check, the shape a MongoDB collection could take
import fs from "node:fs";
import { parseChecklist } from "../../src/checklist.js";
import { decodeCsv } from "../../src/csv.js";
import { generateChecks } from "../../src/mockdata.js";

const arg = (name, dflt) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : dflt; };
const OUT = new URL("./out/", import.meta.url);
const saleItems = parseChecklist(decodeCsv(fs.readFileSync(new URL("../../sample/5-checklist-to-assess.csv", import.meta.url)))).items;
const checks = generateChecks({ saleItems, until: new Date(arg("until", new Date().toISOString())), seed: Number(arg("seed", 42)) });

const csv = (rows) => rows.map((r) => r.map((v) => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(",")).join("\n") + "\n";
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(new URL("checks.csv", OUT), csv([
  ["check_id", "checked_at", "contract_type", "checklist", "pages", "items", "red", "yellow", "green", "overall", "cost_usd", "duration_s"],
  ...checks.map((c) => [c._id, c.checkedAt, c.contractType, c.checklist.name, c.pages, c.checklist.items,
                        c.counts.red, c.counts.yellow, c.counts.green, c.overall, c.costUsd, c.durationS])]));

const monthly = new Map();
for (const c of checks) for (const it of c.items) {
  const key = [c.checkedAt.slice(0, 7), c.contractType, it.id].join("|");
  if (!monthly.has(key)) monthly.set(key, { month: c.checkedAt.slice(0, 7), type: c.contractType, checklist: c.checklist.name, it, checks: 0, red: 0, yellow: 0, green: 0 });
  const row = monthly.get(key);
  row.checks++; row[it.colour]++;
}
fs.writeFileSync(new URL("item-results-monthly.csv", OUT), csv([
  ["month", "contract_type", "checklist", "item_id", "category", "requirement", "severity", "checks", "red", "yellow", "green"],
  ...[...monthly.values()].map((r) => [r.month, r.type, r.checklist, r.it.id, r.it.category, r.it.requirement, r.it.severity,
                                       r.checks, r.red, r.yellow, r.green])]));

fs.writeFileSync(new URL("checks.jsonl", OUT), checks.map((c) => JSON.stringify(c)).join("\n") + "\n");

const by = (k) => checks.reduce((m, c) => (m[k(c)] = (m[k(c)] ?? 0) + 1, m), {});
console.log(`${checks.length} checks up to ${checks.at(-1)?.checkedAt}`);
console.log("by year:", by((c) => c.checkedAt.slice(0, 4)), "overall:", by((c) => c.overall));
console.log("by type:", by((c) => c.contractType));
console.log(`avg cost $${(checks.reduce((s, c) => s + c.costUsd, 0) / checks.length).toFixed(3)}, avg time ${(checks.reduce((s, c) => s + c.durationS, 0) / checks.length).toFixed(1)} s`);
