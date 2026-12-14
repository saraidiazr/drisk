// SIMULATED reporting data: fictional checklist checks for the "Reporting (demo)" tab and tools/mock-data.
// No contract text and no names: only what stored checks would hold (metrics and per-item lights).
// Deterministic: the same seed and end time always give the same checks, and later end times only add checks.
import { colourFor, overallColour } from "./checklist.js";

const DAY = 864e5;
const item = (id, category, requirement, severity) => ({ id, category, requirement, severity });

/** The fictional checklists. Sale uses the sample checklist (passed in), the others are invented. */
export function mockChecklists(saleItems) {
  return {
    Sale: { name: "Compraventa de inmueble", items: saleItems },
    Lease: { name: "Arrendamiento de vivienda", items: [
      item("P01", "Partes", "Identificación del arrendador", "mandatory"), item("P02", "Partes", "Identificación del arrendatario", "mandatory"),
      item("I01", "Inmueble", "Descripción de la vivienda", "mandatory"), item("R01", "Renta", "Importe de la renta", "mandatory"),
      item("R02", "Renta", "Actualización de la renta", "important"), item("F01", "Fianza", "Fianza legal de una mensualidad", "mandatory"),
      item("F02", "Fianza", "Garantías adicionales", "optional"), item("U01", "Duración", "Duración y prórrogas", "mandatory"),
      item("U02", "Duración", "Desistimiento del arrendatario", "important"), item("G01", "Gastos", "Reparto de gastos y suministros", "important"),
      item("D01", "Documentación", "Certificado de eficiencia energética", "mandatory"), item("K01", "KYC", "Medios de pago trazables", "important"),
      item("L01", "Legal", "Ley aplicable y jurisdicción", "optional")] },
    Loan: { name: "Préstamo hipotecario", items: [
      item("P01", "Partes", "Identificación del prestatario", "mandatory"), item("P02", "Partes", "Identificación del prestamista", "mandatory"),
      item("M01", "Precio", "Capital prestado", "mandatory"), item("T01", "Intereses", "Tipo de interés y TAE", "mandatory"),
      item("T02", "Intereses", "Interés de demora", "important"), item("V01", "Plazos", "Plazo y cuadro de amortización", "mandatory"),
      item("V02", "Plazos", "Amortización anticipada y comisiones", "important"), item("H01", "Garantías", "Finca hipotecada y tasación", "mandatory"),
      item("H02", "Garantías", "Seguros vinculados", "important"), item("C01", "Cargas", "Cargas previas", "mandatory"),
      item("K01", "KYC", "Origen de los fondos", "mandatory"), item("K02", "KYC", "Titular real", "important"),
      item("L01", "Legal", "Ley aplicable y jurisdicción", "optional")] },
    Services: { name: "Prestación de servicios", items: [
      item("P01", "Partes", "Identificación del cliente", "mandatory"), item("P02", "Partes", "Identificación del proveedor", "mandatory"),
      item("S01", "Alcance", "Objeto y entregables", "mandatory"), item("S02", "Alcance", "Niveles de servicio", "important"),
      item("H01", "Precio", "Honorarios y forma de pago", "mandatory"), item("H02", "Precio", "Revisión de precios", "optional"),
      item("X01", "Confidencialidad", "Deber de confidencialidad", "important"), item("X02", "Confidencialidad", "Protección de datos (RGPD)", "mandatory"),
      item("R01", "Responsabilidad", "Límite de responsabilidad", "important"), item("T01", "Plazos", "Causas de resolución", "important"),
      item("L01", "Legal", "Ley aplicable y jurisdicción", "optional")] },
  };
}

const TYPE_MIX = { Sale: 45, Lease: 25, Loan: 15, Services: 15 };
const TYPE_RISK = { Sale: 0.30, Lease: 0.22, Loan: 0.40, Services: 0.28 };       // share of "troubled" contracts
const PAGES = { Sale: [6, 14], Lease: [4, 9], Loan: [10, 24], Services: [5, 12] };
// Items that are weak more often than the rest (the usual suspects in a due diligence).
const WEAK = { "Sale:C01": 0.30, "Sale:D03": 0.32, "Sale:K04": 0.40, "Sale:A01": 0.22, "Sale:D02": 0.25, "Sale:K01": 0.18,
               "Lease:R02": 0.30, "Lease:F02": 0.28, "Loan:V02": 0.35, "Loan:H02": 0.30, "Loan:K02": 0.25,
               "Services:R01": 0.38, "Services:X02": 0.30, "Services:S02": 0.26 };

/**
 * Fictional checks from 1 January of the year before `until` up to `until`.
 * Returns [{ _id, checkedAt, contractType, checklist: {name, items}, pages, model, costUsd, durationS, overall, counts, items: [...] }].
 */
export function generateChecks({ saleItems, until = new Date(), seed = 42 }) {
  let s = seed >>> 0;
  const rand = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const between = (a, b) => a + (b - a) * rand();
  const int = (a, b) => Math.floor(between(a, b + 1));
  const pick = (weights) => { let r = rand() * Object.values(weights).reduce((sum, w) => sum + w, 0); for (const [k, w] of Object.entries(weights)) if ((r -= w) < 0) return k; return Object.keys(weights)[0]; };
  const poisson = (l) => { let k = 0, p = Math.exp(-l), sum = p; const u = rand(); while (u > sum) { k++; p *= l / k; sum += p; } return k; };

  const UNTIL = new Date(until);
  const FROM = new Date(Date.UTC(UNTIL.getUTCFullYear() - 1, 0, 1));
  const SPAN = 730 * DAY;                     // trends run over two years, whatever the end date
  const checklists = mockChecklists(saleItems);
  const weakness = {};
  for (const [type, cl] of Object.entries(checklists)) for (const it of cl.items) weakness[`${type}:${it.id}`] = WEAK[`${type}:${it.id}`] ?? between(0.02, 0.10);

  // Volume: a growing team, quieter in August and over Christmas, busier at quarter end.
  const expectedPerDay = (d) => {
    let l = 7.5 + 5.5 * Math.min(1, (d - FROM) / SPAN);
    const m = d.getUTCMonth(), day = d.getUTCDate(), wd = d.getUTCDay();
    if (wd === 0 || wd === 6) l *= 0.08;
    if (m === 7) l *= 0.45;
    if ((m === 11 && day >= 22) || (m === 0 && day <= 6)) l *= 0.3;
    if ([2, 5, 8, 11].includes(m) && day >= 15 && !(m === 11 && day >= 22)) l *= 1.3;
    return l;
  };

  let n = 0;
  const makeCheck = (at) => {
    const type = pick(TYPE_MIX);
    const cl = checklists[type];
    const trend = 1.2 - 0.45 * Math.min(1, (at - FROM) / SPAN);               // contracts improve as the team uses dRisk
    const troubled = rand() < TYPE_RISK[type] * trend;
    const items = cl.items.map((it) => {
      const w = weakness[`${type}:${it.id}`];
      const bad = rand() < (troubled ? Math.min(0.9, w * 1.6 + 0.05) : w * 0.3 * trend);
      const finding = bad ? pick({ violated: 40, partial: 35, not_found: 25 }) : "satisfied";
      const flags = [];
      let colour = colourFor(finding, it.severity);
      if (finding === "satisfied" && rand() < 0.015) { flags.push("quote_unverified"); colour = "yellow"; }   // as the app does
      return { id: it.id, category: it.category, requirement: it.requirement, severity: it.severity, finding, colour, flags };
    });
    const counts = { red: 0, yellow: 0, green: 0 };
    items.forEach((i) => counts[i.colour]++);
    const pages = int(...PAGES[type]);
    const k = items.length;
    // Calibrated to the real sample run (≈ $0.12 and ≈ 26 s for an 8-page contract and 22 items).
    const cost = (0.04 + pages * 0.006 + k * 0.0025) * between(0.88, 1.12);
    let duration = (6 + pages * 1.2 + k * 0.6) * between(0.8, 1.25);
    if (rand() < 0.05) duration *= between(1.6, 2.4);                          // the occasional slow answer
    return {
      _id: `chk_${String(++n).padStart(6, "0")}`, checkedAt: at.toISOString(), contractType: type,
      checklist: { name: cl.name, items: k }, pages, model: "claude-opus-5-5",
      costUsd: Math.round(cost * 10000) / 10000, durationS: Math.round(duration * 10) / 10,
      overall: overallColour(items), counts, items,
    };
  };

  const checks = [];
  for (let d = new Date(FROM); d <= UNTIL; d = new Date(d.getTime() + DAY)) {
    // Every day draws the same random numbers whatever the end time, so past days never change.
    const times = Array.from({ length: poisson(expectedPerDay(d)) }, () => new Date(d.getTime() + between(7, 18) * 36e5)).sort((a, b) => a - b);
    for (const t of times) { const c = makeCheck(t); if (t <= UNTIL) checks.push(c); }
  }
  return checks;
}
