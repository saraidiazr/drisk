// SIMULATED Claude for local tests (DRISK_FAKE_CLAUDE=1 with `npm run dev` / `npm run preview`).
// Deterministic, no network, no cost. Never used on Vercel.
import { readFileSync } from "node:fs";
import { parseChecklist } from "../src/checklist.js";
import { decodeCsv } from "../src/csv.js";

const SAMPLE_CHECKLIST = new URL("../sample/tst_checklist-compraventa.csv", import.meta.url);

function between(text, tag) {
  const m = text.match(new RegExp(`<${tag}>\\n([\\s\\S]*)\\n</${tag}>`));
  return m ? m[1] : "";
}

/** A quote copied verbatim from the page text (a whole line), so the browser can verify it. */
function quoteFrom(pages, n) {
  const lines = pages.flatMap((p) => p.text.split("\n").filter((l) => l.trim().length > 25).map((l) => ({ page: p.page, line: l.trim() })));
  const pick = lines[n % Math.max(lines.length, 1)] ?? { page: 1, line: "" };
  return { page: pick.page, exact_quote: pick.line.slice(0, 140) };
}

function answerCheck(req) {
  const content = req.messages[0].content;
  const checklist = JSON.parse(between(content[0].text, "checklist"));
  const pages = [...between(content[1].text, "document").matchAll(/<page number="(\d+)">\n([\s\S]*?)\n<\/page>/g)]
    .map((m) => ({ page: Number(m[1]), text: m[2] }));
  const findings = checklist.map((item, i) => {
    const kind = ["satisfied", "satisfied", "partial", "not_found", "violated", "satisfied"][i % 6];
    if (kind === "not_found") return { id: item.id, finding: kind, reason: `[simulated] No mention of: ${item.requirement}.`, exact_quote: "", page: 0 };
    // Every 7th item gets a quote that is NOT in the text, to exercise the "quote unverified" downgrade.
    const q = i % 7 === 6 ? { page: 1, exact_quote: "This sentence does not appear in the document." } : quoteFrom(pages, i * 3);
    return { id: item.id, finding: kind, reason: `[simulated] ${kind} — ${item.requirement}.`, ...q };
  });
  return { findings };
}

function answerExtract() {
  const { items } = parseChecklist(decodeCsv(readFileSync(SAMPLE_CHECKLIST)));
  // A real extraction can't know severities exactly: suggest "important" for a few, so the review matters.
  return { items: items.map((it, i) => ({ ...it, severity: i % 5 === 4 ? "important" : it.severity })) };
}

export function fakeClaude() {
  return {
    beta: { messages: { create: async (req) => {
      await new Promise((r) => setTimeout(r, 150));
      const data = req.system.startsWith("You turn a due-diligence checklist") ? answerExtract() : answerCheck(req);
      return { model: "simulated-claude", stop_reason: "end_turn", stop_details: null, usage: {},
               content: [{ type: "text", text: JSON.stringify(data) }] };
    } } },
  };
}
