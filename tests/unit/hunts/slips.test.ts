import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { parseCsv, readCsv, toCsvValue } from "@/lib/hunts/csv";
import type { ActivityRow, FilingRow } from "@/lib/hunts/parse";
import { SLIP_COLUMNS, slips, type SlipOptions } from "@/lib/hunts/slips";

const FIX = fileURLToPath(new URL("../../fixtures/", import.meta.url));
const KEY = fileURLToPath(new URL("../../../scripts/phase0/out/answer-key/hunts_2026_quoted_ai/", import.meta.url));

function parseRows(text: string): Record<string, string>[] {
  const [header, ...body] = parseCsv(text);
  return body.map((cells) => Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ""])));
}

let filings: readonly FilingRow[];
let activities: readonly ActivityRow[];
let want: readonly Record<string, string>[];
beforeAll(async () => {
  filings = (await readCsv(FIX + "answer-key/filings.csv.gz")) as unknown as FilingRow[];
  activities = (await readCsv(FIX + "answer-key/activities.csv.gz")) as unknown as ActivityRow[];
  want = parseRows(readFileSync(KEY + "slips.csv", "utf8"));
});

describe("slips parity with the toolkit answer key", { timeout: 60_000 }, () => {
  it("returns exactly the 193 rows of slips.csv, every column equal, in the key's order", () => {
    // Decision 018: the default pairs quarterly amendments (1A with Q1); the key was made without that.
    const got = slips(filings, activities, { amendmentBase: "upstream" });
    expect(got).toHaveLength(193);
    expect(want).toHaveLength(193);
    const bad: string[] = [];
    want.forEach((row, i) => {
      for (const c of SLIP_COLUMNS) {
        if (toCsvValue(got[i]?.[c]) !== toCsvValue(row[c])) bad.push(`row ${i} (${row.filing_uuid}) ${c}: ${JSON.stringify(got[i]?.[c])} != ${JSON.stringify(row[c])}`);
      }
    });
    expect(bad.slice(0, 5), `${bad.length} mismatches`).toEqual([]);
  });

  it("splits 177 long_description, 8 covered_positions, 6 foreign_entities, 2 affiliated_organizations", () => {
    const counts: Record<string, number> = {};
    for (const r of slips(filings, activities, { amendmentBase: "upstream" })) counts[r.kind] = (counts[r.kind] ?? 0) + 1;
    expect(counts).toEqual({
      long_description: 177, "rare_field:covered_positions": 8, "rare_field:foreign_entities": 6, "rare_field:affiliated_organizations": 2,
    });
  });
});

describe("slips thresholds on small inputs", () => {
  const filing = (i: number, extra: Record<string, string> = {}) => ({
    filing_uuid: `f${i}`, registrant_id: "R1", registrant_name: "Reg One", client_id: `c${i}`, client_name: `Client ${i}`,
    filing_year: "2026", filing_period: "first_quarter", filing_type: "Q1", covered_positions: "", ...extra,
  });
  const ten = Array.from({ length: 10 }, (_, i) => filing(i));
  const act = (i: number, len: number) => ({ filing_uuid: `f${i}`, registrant_id: "R1", registrant_name: "Reg One", client_name: `Client ${i}`, description: "x".repeat(len) });

  it("rare_share is inclusive: 1 of 10 filled is a slip at 0.1, not at 0.09", () => {
    const rows = [filing(0, { covered_positions: "Former staffer" }), ...ten.slice(1)];
    const hit = slips(rows, []);
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatchObject({ kind: "rare_field:covered_positions", detail: "Former staffer", norm: "covered_positions empty on 9 of 10 filings", filing_uuid: "f0" });
    expect(slips(rows, [], { rareShare: 0.09 })).toHaveLength(0);
  });

  it("min_filings: nine filings are too few", () => {
    const rows = [filing(0, { covered_positions: "Former staffer" }), ...ten.slice(1, 9)];
    expect(slips(rows, [])).toHaveLength(0);
  });

  it("length_factor is inclusive: floor is max(300, 3 x median); 600 chars flags at 3.0, not at 3.01", () => {
    const acts = [...Array.from({ length: 9 }, (_, i) => act(i, 200)), act(9, 600)];
    const hit = slips(ten, acts);
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatchObject({ kind: "long_description", filing_uuid: "f9", norm: "median description 200 chars over 10 activity rows" });
    expect(hit[0].detail.startsWith("600 chars: ")).toBe(true);
    expect(slips(ten, acts, { lengthFactor: 3.01 })).toHaveLength(0);
  });

  it("min_long_chars is the floor when the median is small", () => {
    const acts = [...Array.from({ length: 9 }, (_, i) => act(i, 10)), act(9, 300)];
    expect(slips(ten, acts)).toHaveLength(1);
    expect(slips(ten, acts, { minLongChars: 301 })).toHaveLength(0);
  });

  it("lengths count code points, not UTF-16 units", () => {
    const acts = [...Array.from({ length: 9 }, (_, i) => act(i, 10)), { ...act(9, 0), description: "\u{1F600}".repeat(299) }];
    expect(slips(ten, acts)).toHaveLength(0);
  });
});

// Expected strings below were derived from lda_hunts.py 337-352 (the amendment branch) and _base_type
// (270-276), then confirmed by running a scratch copy of that Python on the same rows.
describe("slips amendment_pair path (the answer key has no such rows)", () => {
  const PRINT = (u: string) => `https://lda.senate.gov/filings/public/filing/${u}/print/`;
  const filler = Array.from({ length: 8 }, (_, i) => ({
    filing_uuid: `x${i}`, registrant_id: "R1", registrant_name: "Reg One", client_id: `x${i}`, client_name: `Filler ${i}`,
    filing_year: "2026", filing_period: "first_quarter", filing_type: "Q1",
  }));
  const f = (uuid: string, client: string, type: string, period: string, extra: Record<string, string> = {}) => ({
    filing_uuid: uuid, registrant_id: "R1", registrant_name: "Reg One", client_id: client, client_name: `Client ${client}`,
    filing_year: "2026", filing_period: period, filing_type: type, income: "1000", expenses: "", n_activities: "2", ...extra,
  });
  const pairs = (rows: readonly Record<string, string>[], opts: SlipOptions = {}) =>
    slips([...rows, ...filler], [], opts).filter((r) => r.kind === "amendment_pair").map((r) => ({
      filing_uuid: r.filing_uuid, paired: r.paired_filing_uuid, detail: r.detail, norm: r.norm, client: r.client_name, url: r.filing_document_url,
    }));

  it("Q2A beside its Q2: one row, changed fields listed in income, expenses, n_activities order", () => {
    const out = pairs([
      f("o1", "c1", "Q2", "second_quarter", { expenses: "10" }),
      f("a1", "c1", "Q2A", "second_quarter", { income: "1500", expenses: "20" }),
    ]);
    expect(out).toEqual([{
      filing_uuid: "a1", paired: "o1", detail: "income 1000 -> 1500; expenses 10 -> 20",
      norm: "Q2A amends Q2 for the same client and period", client: "Client c1", url: PRINT("a1"),
    }]);
  });

  it("RA pairs with RR (R doubled), and an amendment with no field change says so", () => {
    const out = pairs([f("o2", "c2", "RR", "registration"), f("a2", "c2", "RA", "registration")]);
    expect(out).toEqual([{
      filing_uuid: "a2", paired: "o2", detail: "no change in income, expenses or activity count",
      norm: "RA amends RR for the same client and period", client: "Client c2", url: PRINT("a2"),
    }]);
  });

  it("an amendment with no original in the input yields no row; neither does an original on its own", () => {
    expect(pairs([f("a3", "c3", "Q3A", "third_quarter"), f("o3", "c4", "Q3", "third_quarter")])).toEqual([]);
  });

  it("a different client or period does not pair", () => {
    expect(pairs([f("o4", "c5", "Q2", "second_quarter"), f("a4", "c6", "Q2A", "second_quarter"), f("a5", "c5", "Q2A", "third_quarter")])).toEqual([]);
  });

  it("type matching ignores case and edge whitespace; norm quotes the raw types", () => {
    const out = pairs([f("o6", "c7", " q2 ", "second_quarter"), f("a6", "c7", " q2a ", "second_quarter", { n_activities: "3" })]);
    expect(out).toEqual([{
      filing_uuid: "a6", paired: "o6", detail: "n_activities 2 -> 3",
      norm: " q2a  amends  q2  for the same client and period", client: "Client c7", url: PRINT("a6"),
    }]);
  });

  it("a one-letter type and a type without the A suffix are not amendments", () => {
    expect(pairs([f("o7", "c8", "A", "second_quarter"), f("a7", "c8", "Q2", "second_quarter"), f("a8", "c8", "Q2", "second_quarter")])).toEqual([]);
  });
});

// Decision 018: "lda" (default) pairs 1A-4A with Q1-Q4; "upstream" keeps Latent Trace's rule.
describe("slips amendmentBase (decision 018)", () => {
  const PRINT = (u: string) => `https://lda.senate.gov/filings/public/filing/${u}/print/`;
  const filler = Array.from({ length: 8 }, (_, i) => ({
    filing_uuid: `x${i}`, registrant_id: "R1", registrant_name: "Reg One", client_id: `x${i}`, client_name: `Filler ${i}`,
    filing_year: "2026", filing_period: "first_quarter", filing_type: "Q9",
  }));
  const f = (uuid: string, client: string, type: string, period: string, extra: Record<string, string> = {}) => ({
    filing_uuid: uuid, registrant_id: "R1", registrant_name: "Reg One", client_id: client, client_name: `Client ${client}`,
    filing_year: "2026", filing_period: period, filing_type: type, income: "110000", expenses: "", n_activities: "2", ...extra,
  });
  const pairs = (rows: readonly Record<string, string>[], opts: SlipOptions = {}) =>
    slips([...rows, ...filler], [], opts).filter((r) => r.kind === "amendment_pair").map((r) => [r.filing_uuid, r.paired_filing_uuid, r.detail, r.norm]);

  const q1 = [f("o1", "c1", "Q1", "first_quarter"), f("a1", "c1", "1A", "first_quarter", { income: "30000" })];
  it("lda (the default): 1A pairs with Q1", () => {
    const want = [["a1", "o1", "income 110000 -> 30000", "1A amends Q1 for the same client and period"]];
    expect(pairs(q1)).toEqual(want);
    expect(pairs(q1, { amendmentBase: "lda" })).toEqual(want);
  });
  it("upstream: 1A never pairs with Q1", () => {
    expect(pairs(q1, { amendmentBase: "upstream" })).toEqual([]);
  });
  it("lda: 2A, 3A and 4A pair with Q2, Q3 and Q4, with case and spaces handled", () => {
    const rows = [
      f("o2", "c2", "Q2", "second_quarter"), f("a2", "c2", " 2a ", "second_quarter", { income: "1" }),
      f("o4", "c4", "Q4", "fourth_quarter"), f("a4", "c4", "4A", "fourth_quarter", { income: "2" }),
    ];
    expect(pairs(rows).map((r) => [r[0], r[1]])).toEqual([["a2", "o2"], ["a4", "o4"]]);
  });
  it("lda: a no-activity amendment (1AY) pairs with Q1 or Q1Y: the file name says it amends the quarter's report", () => {
    expect(pairs([f("o5", "c5", "Q1Y", "first_quarter"), f("a5", "c5", "1AY", "first_quarter", { income: "5" })]).map((r) => [r[0], r[1]])).toEqual([["a5", "o5"]]);
    expect(pairs([f("o6", "c6", "Q1", "first_quarter"), f("a6", "c6", "1AY", "first_quarter", { income: "5" })]).map((r) => [r[0], r[1]])).toEqual([["a6", "o6"]]);
  });
  it.each(["lda", "upstream"] as const)("%s: MA pairs with MM and YA with YY", (mode) => {
    const rows = [
      f("om", "c7", "MM", "mid_year"), f("am", "c7", "MA", "mid_year", { income: "1" }),
      f("oy", "c8", "YY", "year_end"), f("ay", "c8", "YA", "year_end", { income: "2" }),
    ];
    expect(pairs(rows, { amendmentBase: mode })).toEqual([
      ["am", "om", "income 110000 -> 1", "MA amends MM for the same client and period"],
      ["ay", "oy", "income 110000 -> 2", "YA amends YY for the same client and period"],
    ]);
  });
  it("lda: when Q1 and Q1Y both exist, Q1 wins even if Q1Y comes first in the input", () => {
    const out = pairs([f("o8y", "c9", "Q1Y", "first_quarter"), f("o8", "c9", "Q1", "first_quarter"), f("a8", "c9", "1AY", "first_quarter", { income: "5" })]);
    expect(out.map((r) => [r[0], r[1]])).toEqual([["a8", "o8"]]);
  });
  it.each([
    ["Q2A", "Q2", true], ["1A", "Q1", false], ["1AY", "Q1", false], ["1AA", "Q1", false], ["A", "Q1", false], [" 2a ", "Q2", false],
  ] as const)("upstream: amendment %j with original %j pairs = %s", (amType, origType, paired) => {
    const rows = [f("o9", "c10", origType, "p"), f("a9", "c10", amType, "p", { income: "5" })];
    expect(pairs(rows, { amendmentBase: "upstream" }).map((r) => r[1])).toEqual(paired ? ["o9"] : []);
  });
  it("the quarterly pairing carries the amendment's own print URL", () => {
    const r = slips([...q1, ...filler], []).find((x) => x.kind === "amendment_pair");
    expect(r?.filing_document_url).toBe(PRINT("a1"));
  });
});
