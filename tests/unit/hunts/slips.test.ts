import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { parseCsv, readCsv, toCsvValue } from "@/lib/hunts/csv";
import type { ActivityRow, FilingRow } from "@/lib/hunts/parse";
import { SLIP_COLUMNS, slips } from "@/lib/hunts/slips";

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
    const got = slips(filings, activities);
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
    for (const r of slips(filings, activities)) counts[r.kind] = (counts[r.kind] ?? 0) + 1;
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
