// Rules review I4 and I5: a trust badge is the server's, never the model's, and a title never carries a number the model wrote.
// TierChip and VerdictChip the model writes are dropped (no record or lead check backs them); every tier on a model-written
// SourceChip, FilingCard, Timeline, Ledger or CareerLine is set from the records (ground_truth: a stored filing backs it, which the
// record check makes sure of); a count, dollar figure or percentage in a Panel, Section or FilingCard title is taken out.
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { putRecords } from "@/lib/records/cache";
import { vetPanelStatement } from "@/lib/ask/leads";

const FILING = "lda:3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a11";
let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await putRecords(db, [{ ref: FILING, source: "lda", nativeId: FILING.slice(4), url: "https://lda.gov/x", fetchedAt: "2026-12-17T00:00:00.000Z", payload: { income: "40000.00" } }]);
}, 60_000);

const vet = (text: string) => vetPanelStatement(db, text, new Set());
const textOf = async (t: string) => {
  const e = await vet(t);
  return e.type === "statements" ? e.text : e;
};

describe("trust badges are the server's (rules I4)", () => {
  it("a TierChip or VerdictChip the model writes is dropped, alone or inside a Section", async () => {
    expect(await vet(`c = TierChip("ground_truth")\n`)).toMatchObject({ type: "statement_dropped", name: "c", reason: "model_wrote_badge", component: "TierChip" });
    expect(await vet(`v = VerdictChip("holds")\n`)).toMatchObject({ type: "statement_dropped", name: "v", reason: "model_wrote_badge", component: "VerdictChip" });
    expect(await vet(`s = Section("Checks", "x", [VerdictChip("holds", "it held")])\n`)).toMatchObject({ type: "statement_dropped", name: "s", component: "VerdictChip" });
  });

  it("a SourceChip's or FilingCard's tier is set from its record, whatever the model wrote", async () => {
    expect(await textOf(`c = SourceChip("${FILING}", "Q1 2026 report", "2026-04-20", "lead")\n`)).toBe(`c = SourceChip("${FILING}", "Q1 2026 report", "2026-04-20", "ground_truth")\n`);
    expect(await textOf(`f = FilingCard("${FILING}", [], "Q1 2026 report", "tentative")\n`)).toBe(`f = FilingCard("${FILING}", [], "Q1 2026 report", "ground_truth")\n`);
  });

  it("a tier on a Timeline event or a Ledger row is set from its sourceRef", async () => {
    const t = `t = Timeline([{date: "2026-04-20", label: "Report filed", kind: "filing", sourceRef: "${FILING}", tier: "lead"}])\n`;
    expect(await textOf(t)).toBe(`t = Timeline([{date: "2026-04-20", label: "Report filed", kind: "filing", sourceRef: "${FILING}", tier: "ground_truth"}])\n`);
  });

  it("a statement with no tier passes exactly as written", async () => {
    const t = `c = SourceChip("${FILING}", "Q1 2026 report")\n`;
    expect(await textOf(t)).toBe(t);
  });
});

describe("titles carry no model numbers (rules I5)", () => {
  it("a count, a dollar figure or a percentage leaves a Section, Panel or FilingCard title; bill numbers and years stay", async () => {
    expect(await textOf(`s = Section("235 filings on S. 1367 in 2026", "x", [c])\n`)).toBe(`s = Section("filings on S. 1367 in 2026", "x", [c])\n`);
    expect(await textOf(`root = Panel("$4.2 million, 40% in-house", [s])\n`)).toBe(`root = Panel("in-house", [s])\n`);
    expect(await textOf(`f = FilingCard("${FILING}", [], "Q1 2026 report: $40,000")\n`)).toBe(`f = FilingCard("${FILING}", [], "Q1 2026 report:")\n`);
  });
});
