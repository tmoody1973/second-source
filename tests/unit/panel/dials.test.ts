// Task 23: the panel's dials (decision 021). A date range and a minimum amount re-filter the rows in code, and the panel's
// figure statements are written again from what is left, by the same panelFigures the server ran: no model call. Real filings:
// Radius Advocacy's 2026 reports (57 rows once the two amendments replace their originals; two repeated-amount pairs).
// Expected sums were recomputed separately in Python from the same rows.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RecordRef } from "@/lib/domain";
import { applyDials, dialBounds, dialOverrides, OPEN_DIALS } from "@/lib/panel/dials";
import { factRows } from "@/lib/panel/rows";
import { panelFigures } from "@/lib/panel/statements";
import type { SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../fixtures/${p}`, import.meta.url), "utf8")) as LdaFiling[];
const rec = (f: LdaFiling): SourceRecord => ({ ref: `lda:${f.filing_uuid}` as RecordRef, source: "lda", nativeId: f.filing_uuid, url: "https://lda.gov/x", fetchedAt: "2026-12-14T00:00:00.000Z", payload: f });
const RADIUS = factRows(read("lda/radius-400599826.json").map(rec));
const CACHE = factRows(read("replies/record-cache.json").map(rec));
const NODE = "registrant:400599826";
const Q1_AMENDMENT = "lda:0cbc32ed-55c5-4b5f-bede-4eeecc5de51f"; // posted 2026-07-19; replaced the Q1 original posted in April

describe("dialBounds", () => {
  it("the date range runs from the earliest to the latest posting, and the amount stops are each distinct amount", () => {
    const b = dialBounds(RADIUS);
    expect(b.from).toBe("2026-04-16");
    expect(b.to).toBe("2026-10-20");
    expect(b.amounts).toEqual([20000, 30000, 40000, 50000, 60000]); // the replaced Q1 original's 110,000 is gone
  });

  it("registrations only: no amount stops", () => {
    expect(dialBounds(CACHE.filter((r) => r.amountUsd === null)).amounts).toEqual([]);
  });
});

describe("applyDials", () => {
  it("open dials keep every row and leave nothing out", () => {
    const r = applyDials(RADIUS, OPEN_DIALS);
    expect(r.rows).toHaveLength(57);
    expect(r.out).toEqual({ noDate: 0, before: 0, after: 0, noAmount: 0, below: 0 });
  });

  it("a start date leaves out what was posted before it, and says how many", () => {
    const r = applyDials(RADIUS, { ...OPEN_DIALS, from: "2026-07-01" });
    expect(r.rows).toHaveLength(38);
    expect(r.out.before).toBe(19);
    expect(r.rows.every((x) => (x.date as string) >= "2026-07-01")).toBe(true);
  });

  it("an end date is inclusive", () => {
    const r = applyDials(RADIUS, { ...OPEN_DIALS, to: "2026-04-16" });
    expect(r.rows.every((x) => x.date === "2026-04-16")).toBe(true);
    expect(r.rows.length + r.out.after).toBe(57);
  });

  it("a minimum amount leaves out smaller amounts and filings that give none, each counted apart", () => {
    const r = applyDials(RADIUS, { ...OPEN_DIALS, minAmount: 60000 });
    expect(r.rows).toHaveLength(3);
    expect(r.out.noAmount).toBe(1);
    expect(r.out.below).toBe(53);
  });

  // Review I2: the April Q1 original is not in the rows (its July amendment replaced it), so "to June 30" hides Q1's money.
  it("counts the amendments it leaves out, whose replaced reports are not in the rows", () => {
    const r = applyDials(RADIUS, { ...OPEN_DIALS, to: "2026-06-30" });
    expect(r.rows.map((x) => x.ref)).not.toContain(Q1_AMENDMENT);
    expect(r.amended).toBe(2);
    expect(applyDials(RADIUS, OPEN_DIALS).amended).toBe(0);
  });

  it("each row left out is counted once, under the first reason that applies", () => {
    const r = applyDials(RADIUS, { from: "2026-07-01", to: null, minAmount: 60000 });
    const o = r.out;
    expect(r.rows.length + o.noDate + o.before + o.after + o.noAmount + o.below).toBe(57);
  });
});

describe("dialOverrides", () => {
  const figures = panelFigures(NODE, RADIUS);

  it("open dials write nothing: the server's statements stand", () => {
    expect(dialOverrides(NODE, RADIUS, null, false, OPEN_DIALS)).toBeNull();
  });

  it("from July on: the figures are counted again over what is left, amendment and repeat rules kept", () => {
    const text = dialOverrides(NODE, RADIUS, null, false, { ...OPEN_DIALS, from: "2026-07-01" }) as string;
    expect(text).toMatch(/^fig_filings = StatTile\(38, /m);
    expect(text).toMatch(/^fig_dollars = StatTile\(1450000, "USD", "Reported income and expenses", null, \[[^\]]+\], "37 reports, /m);
    // The Q1 amendment, posted in July, is counted; the April original it replaced never is.
    const kept = applyDials(RADIUS, { ...OPEN_DIALS, from: "2026-07-01" }).rows.map((r) => r.ref);
    expect(kept).toContain(Q1_AMENDMENT);
  });

  it("writes every server statement again, or sets it to null when nothing is left for it, and never the root", () => {
    const text = dialOverrides(NODE, RADIUS, null, false, { ...OPEN_DIALS, minAmount: 60000 }) as string;
    const names = text.split("\n").map((l) => l.slice(0, l.indexOf(" =")));
    expect(new Set(names)).toEqual(new Set(figures?.byName.keys()));
    expect(names).not.toContain("root");
    expect(text).toMatch(/^timeline_filings = null$/m); // the one filing with no amount is left out
  });

  it("nothing left: every server statement is null", () => {
    const text = dialOverrides(NODE, RADIUS, null, false, { ...OPEN_DIALS, from: "2027-01-01" }) as string;
    expect(text.split("\n").every((l) => / = null$/.test(l))).toBe(true);
  });

  it("Everyone: the summary sentence is written again from what is left", () => {
    const text = dialOverrides(NODE, RADIUS, null, true, { ...OPEN_DIALS, from: "2026-07-01" }) as string;
    expect(text).toMatch(/^summary = TextBlock\("In the forms shown: RADIUS ADVOCACY, LLC, a lobbying firm, reported being paid \$1,450,000 /m);
  });

  // Review I1: a cut panel (40 of 120 sent) under a filter covers what is kept, of those 40, and says so.
  it("a filtered, cut panel says the figures count the kept filings of the most recent sent, with the total on record", () => {
    const cut = { shown: 57, total: 120 };
    const text = dialOverrides(NODE, RADIUS, cut, false, { ...OPEN_DIALS, from: "2026-07-01" }) as string;
    expect(text).toContain("Counted from 38 of the 57 most recent filings; 120 are on record.");
    expect(text).not.toContain("every figure covers those 57 only");
    const plain = dialOverrides(NODE, RADIUS, cut, true, { ...OPEN_DIALS, from: "2026-07-01" }) as string;
    expect(plain).toMatch(/^summary = TextBlock\(".* This counts only 38 of the 57 most recent of 120 lobbying forms\."\)$/m);
  });
});

// Task 23 review M1: twins posted Jul 10 and Jul 25 with one amount; "from Jul 16" keeps only the later one, which then counts
// as new money. The dials say a kept form repeats the amount of one they leave out.
describe("a repeated amount split by the dates (T30a, review M1)", () => {
  const [a, b] = ["lda:f589b972-1edf-43a7-a5af-dcc93f09e091", "lda:e694f503-df57-4f74-90e0-32ed7488135d"];
  const rows = RADIUS.map((r) => (r.ref === a ? { ...r, date: "2026-07-10" } : r.ref === b ? { ...r, date: "2026-07-25" } : r));
  it("counts the kept forms whose twin is left out", () => {
    expect(applyDials(rows, { ...OPEN_DIALS, from: "2026-07-16" }).twinsOut).toBe(1);
    expect(applyDials(rows, OPEN_DIALS).twinsOut).toBe(0);
    expect(applyDials(rows, { ...OPEN_DIALS, from: "2026-07-01" }).twinsOut).toBe(0); // both kept: counted once, as ever
  });
});

// Review M2: under a dial, Everyone's summary is about the forms shown, and says so.
describe("Everyone's summary under the dials (T30a, review M2)", () => {
  it("starts 'In the forms shown:'", () => {
    const text = dialOverrides(NODE, RADIUS, null, true, { ...OPEN_DIALS, from: "2026-07-01" }) as string;
    expect(text).toMatch(/^summary = TextBlock\("In the forms shown: RADIUS ADVOCACY, LLC, a lobbying firm, /m);
  });
});
