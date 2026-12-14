import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parseCsv, readCsv, toCsvValue } from "@/lib/hunts/csv";
import { PEER_ANOMALY_COLUMNS, peerAnomalies } from "@/lib/hunts/peer-anomalies";
import { getReceipts } from "@/lib/sources/fec";
import type { FilingRow } from "@/lib/hunts/parse";

const FIX = fileURLToPath(new URL("../../fixtures/", import.meta.url));
const KEY = fileURLToPath(new URL("../../../scripts/phase0/out/answer-key/hunts_2026_quoted_ai/", import.meta.url));

/** The answer-key CSVs are plain text; key each row by its header. */
function parseRows(text: string): Record<string, string>[] {
  const [header, ...body] = parseCsv(text);
  return body.map((cells) => Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ""])));
}

let filings: readonly FilingRow[];
let want: readonly Record<string, string>[];
beforeAll(async () => {
  filings = (await readCsv(FIX + "answer-key/filings.csv.gz")) as unknown as FilingRow[];
  want = parseRows(readFileSync(KEY + "peer_anomalies.csv", "utf8"));
});

describe("peerAnomalies parity with the toolkit answer key", { timeout: 60_000 }, () => {
  it("returns exactly the 25 rows of peer_anomalies.csv, every column equal", () => {
    const got = peerAnomalies(filings);
    expect(got).toHaveLength(25);
    expect(want).toHaveLength(25);
    const bad: string[] = [];
    want.forEach((row, i) => {
      for (const c of PEER_ANOMALY_COLUMNS) {
        if (toCsvValue(got[i]?.[c]) !== toCsvValue(row[c])) bad.push(`row ${i} (${row.filing_uuid}) ${c}: ${JSON.stringify(got[i]?.[c])} != ${JSON.stringify(row[c])}`);
      }
    });
    expect(bad.slice(0, 5), `${bad.length} mismatches`).toEqual([]);
  });

  it("the first row is INVARIANT LLC, ratio 0.125, low", () => {
    const first = peerAnomalies(filings)[0];
    expect(first).toMatchObject({ filing_uuid: "1bd28579-d0e7-4a9b-88ea-c6beec623d7c", group_key: "INVARIANT LLC", ratio_to_median: "0.125", direction: "low" });
  });
});

describe("peerAnomalies on FEC receipts (generic over the row type)", () => {
  beforeEach(() => vi.stubEnv("FEC_API_KEY", "test-key-not-real"));
  afterEach(() => vi.unstubAllEnvs());

  const receipts = async () => {
    const body = readFileSync(FIX + "fec/schedule-a-sample.json", "utf8");
    const r = await getReceipts({ committeeIds: ["C00415331"], twoYearPeriod: 2026 }, { maxPages: 1, fetchImpl: async () => new Response(body) });
    if (r.status !== "ok") throw new Error("expected ok");
    return r.rows;
  };
  const opts = { measure: "amount", by: "committee_id", segment: null, minPeers: 2, threshold: 0.5, minRatio: 1.0, idKey: "sub_id", urlKey: "pdf_url" } as const;

  it("every output row carries the receipt's own sub_id and its pdf_url", async () => {
    const rows = await receipts();
    const bySub = new Map(rows.map((r) => [r.sub_id, r]));
    const out = peerAnomalies(rows, opts);
    expect(out.length).toBeGreaterThan(0);
    for (const o of out) {
      const src = bySub.get(o.filing_uuid);
      expect(src, `sub_id ${o.filing_uuid}`).toBeDefined();
      expect(o.filing_document_url).toBe(src?.pdf_url);
      expect(o.filing_document_url).toMatch(/^https:\/\/docquery\.fec\.gov\//);
      expect(o.measure).toBe("amount");
    }
  });

  const rec = (sub_id: string, amount: number, pdf_url: string | null) => ({ sub_id, committee_id: "C1", amount, pdf_url });
  const base = [rec("a", 100, "https://docquery.fec.gov/a"), rec("b", 100, "https://docquery.fec.gov/b"), rec("c", 100, "https://docquery.fec.gov/c"), rec("d", 100, "https://docquery.fec.gov/d")];
  const small = { measure: "amount", by: "committee_id", segment: null, minPeers: 5, idKey: "sub_id", urlKey: "pdf_url" } as const;

  it("skips a row with no pdf_url before grouping: its id never appears and the group n excludes it", () => {
    const out = peerAnomalies([...base, rec("x", 100, null), rec("big", 100000, "https://docquery.fec.gov/big")], small);
    expect(out.map((o) => o.filing_uuid)).toEqual(["big"]);
    expect(out[0].group_n).toBe("5"); // 6 rows in, 1 uncitable
  });
  it("an uncitable outlier yields no lead at all", () => {
    expect(peerAnomalies([...base, rec("x", 100, "https://docquery.fec.gov/x"), rec("big", 100000, null)], small)).toEqual([]);
  });
});
