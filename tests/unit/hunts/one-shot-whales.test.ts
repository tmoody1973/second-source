import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { readCsv } from "@/lib/hunts/csv";
import { ONE_SHOT_WHALE_COLUMNS, oneShotWhales } from "@/lib/hunts/one-shot-whales";
import type { FilingRow } from "@/lib/hunts/parse";

const FIX = fileURLToPath(new URL("../../fixtures/", import.meta.url));
const KEY = fileURLToPath(new URL("../../../scripts/phase0/out/answer-key/hunts_2026_quoted_ai/", import.meta.url));

let filings: readonly FilingRow[];
beforeAll(async () => {
  filings = (await readCsv(FIX + "answer-key/filings.csv.gz")) as unknown as FilingRow[];
});

describe("oneShotWhales parity with the toolkit answer key", { timeout: 60_000 }, () => {
  it("returns 0 rows, as one_shot_whales.csv does (header only)", () => {
    const csv = readFileSync(KEY + "one_shot_whales.csv", "utf8");
    expect(csv.trim().split("\n")).toEqual([ONE_SHOT_WHALE_COLUMNS.join(",")]);
    expect(oneShotWhales(filings)).toEqual([]);
  });

  // The fixture has no whales, so these small inputs pin the formatting the key cannot reach.
  const rows = [
    { filing_uuid: "u1", client_name: "O'Brien Co", income: "9,000,000.5", registrant_name: "R1", filing_year: "2026", filing_period: "first_quarter" },
    ...Array.from({ length: 20 }, (_, i) => ({ filing_uuid: `s${i}`, client_name: `C${i}`, income: String(1000 + i), registrant_name: "R", filing_year: "2026", filing_period: "x" })),
  ];
  it("full ordered output: the huge client first, C19 on the 95th percentile kept, C18 out", () => {
    const out = oneShotWhales(rows);
    expect(out.map((r) => [r.filing_uuid, r.group_sum, r.sum_percentile_rank])).toEqual([
      ["u1", "9e+06", "95.2"],
      ["s19", "1019", "90.5"],
    ]);
  });
  it("k limits the list to the first rows", () => {
    expect(oneShotWhales(rows, { k: 1 }).map((r) => r.filing_uuid)).toEqual(["u1"]);
  });
  it("rarityPct changes membership", () => {
    expect(oneShotWhales(rows, { rarityPct: 100 }).map((r) => r.filing_uuid)).toEqual(["u1"]);
    expect(oneShotWhales(rows, { rarityPct: 85 }).map((r) => r.filing_uuid)).toEqual(["u1", "s19", "s18", "s17"]);
  });
  it("skips a row with no pdf_url before grouping when keys are customised", () => {
    const fec = [
      { sub_id: "w", committee_id: "A", amount: 5, pdf_url: null },
      { sub_id: "v", committee_id: "B", amount: 1, pdf_url: "https://docquery.fec.gov/v" },
    ];
    const out = oneShotWhales(fec, { by: "committee_id", measure: "amount", idKey: "sub_id", urlKey: "pdf_url", rarityPct: 0 });
    expect(out.map((r) => r.filing_uuid)).toEqual(["v"]);
    expect(out[0].filing_document_url).toBe("https://docquery.fec.gov/v");
  });
  it("a single huge client is a lead with Python's %g, %.1f, %r and json.dumps text", () => {
    const [w] = oneShotWhales(rows);
    expect(w).toMatchObject({
      filing_uuid: "u1", group_count: "1", group_sum: "9e+06", sum_percentile_rank: "95.2", measure_value: "9e+06",
      filing_document_url: "https://lda.senate.gov/filings/public/filing/u1/print/",
      why: `client_name "O'Brien Co" appears 1 time(s) with total income 9e+06, above 95% of client_name totals`,
      query_json: '{"by": "client_name", "hunt": "one_shot_whales", "k": 50, "max_count": 1, "measure": "income", "rarity_pct": 95.0}',
    });
  });
  it("a client seen twice is not a one-shot", () => {
    expect(oneShotWhales([...rows, { ...rows[0], filing_uuid: "u2" }]).map((r) => r.filing_uuid)).not.toContain("u1");
  });
});
