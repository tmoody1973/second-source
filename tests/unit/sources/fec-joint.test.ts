import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getJointTransfers } from "@/lib/sources/fec";
import { resetHttpState } from "@/lib/sources/http";

// Line 12 (transfers in) on four members' principal committees, recorded 2026-12-18 and trimmed to six rows.
const LINE12 = readFileSync("tests/fixtures/fec/schedule-a-transfers-line12-2026.json", "utf8");
const EMPTY = JSON.stringify({ results: [], pagination: { last_indexes: null } });
const json = (body: string, status = 200) => new Response(body, { status });

beforeEach(() => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  resetHttpState();
});
afterEach(() => vi.unstubAllEnvs());

describe("getJointTransfers", () => {
  it("asks for line 12 transfers from committees on these committees' own reports, since the date", async () => {
    const urls: URL[] = [];
    let n = 0;
    await getJointTransfers({ committeeIds: ["C00832436", "C00540302"], twoYearPeriods: [2026], minDate: "2025-01-01" }, {
      fetchImpl: (async (u: URL) => (urls.push(new URL(String(u))), json(n++ === 0 ? LINE12 : EMPTY))) as unknown as typeof fetch,
    });
    const q = urls[0]!.searchParams;
    expect(q.getAll("committee_id")).toEqual(["C00832436", "C00540302"]);
    expect(q.get("line_number")).toBe("F3-12");
    expect(q.get("is_individual")).toBe("false");
    expect(q.get("min_date")).toBe("2025-01-01");
  });

  it("keeps a transfer only when FEC files the giver as a joint fundraising committee (designation J), and never a memo line", async () => {
    let n = 0;
    const r = await getJointTransfers({ committeeIds: ["C00832436", "C00540302", "C00532465"], twoYearPeriods: [2026] }, {
      fetchImpl: (async () => json(n++ === 0 ? LINE12 : EMPTY)) as unknown as typeof fetch,
    });
    expect(r.unchecked).toEqual([]);
    expect(r.rows.map((x) => [x.committee_id, x.contributor_id, x.amount])).toEqual([
      ["C00832436", "C00832949", 244999.26],
      ["C00832436", "C00832949", 43377.44],
      ["C00832436", "C00837518", 58861.53],
      ["C00540302", "C00837518", 32492.06],
      ["C00532465", "C00897918", 2497.76],
    ]);
    expect(r.rows[0]).toMatchObject({ contributor_name: "PETE RICKETTS VICTORY FUND", contributor_designation: "J" });
  });

  it("a batch FEC does not answer is listed as unchecked, never as no transfers", async () => {
    const r = await getJointTransfers({ committeeIds: ["C00832436"], twoYearPeriods: [2026] }, {
      fetchImpl: (async () => json("{}", 422)) as unknown as typeof fetch,
    });
    expect(r.rows).toEqual([]);
    expect(r.unchecked).toEqual([{ committeeIds: ["C00832436"], reason: expect.objectContaining({ status: "could_not_check" }) }]);
  });
});
