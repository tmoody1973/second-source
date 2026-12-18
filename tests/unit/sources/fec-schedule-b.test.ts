import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDisbursements } from "@/lib/sources/fec";
import { resetHttpState } from "@/lib/sources/http";

// The Anthropic PAC's own Schedule B for 2026, both pages, recorded 2026-12-18 and trimmed to a few rows each.
const fx = (p: string) => readFileSync(`tests/fixtures/fec/${p}`, "utf8");
const PAGE1 = fx("schedule-b-C00946111-2026-page1.json");
const PAGE2 = fx("schedule-b-C00946111-2026-page2.json");
const EMPTY = JSON.stringify({ results: [], pagination: { last_indexes: null } });
const json = (body: string, status = 200) => new Response(body, { status });

beforeEach(() => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  resetHttpState();
});
afterEach(() => vi.unstubAllEnvs());

/** Serves page 1, then page 2 when asked with page 1's last_indexes, then an empty page. */
const pages = (urls: URL[]) =>
  (async (u: URL) => {
    const url = new URL(String(u));
    urls.push(url);
    const at = url.searchParams.get("last_index");
    return json(at === null ? PAGE1 : at === "4090120261595617356" ? PAGE2 : EMPTY);
  }) as unknown as typeof fetch;

describe("getDisbursements (the PAC's own Schedule B)", () => {
  it("reads every page by last_indexes and returns each line as the PAC filed it, with its filing link and date", async () => {
    const urls: URL[] = [];
    const r = await getDisbursements({ committeeId: "C00946111", twoYearPeriod: 2026 }, { fetchImpl: pages(urls) });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(urls[0]!.pathname).toBe("/v1/schedules/schedule_b/");
    expect(urls[0]!.searchParams.get("committee_id")).toBe("C00946111");
    expect(urls[1]!.searchParams.get("last_disbursement_date")).toBe("2026-07-07");
    expect(r.truncated).toBeUndefined();
    expect(r.rows).toHaveLength(10);
    const rounds = r.rows.find((x) => x.recipient_committee_id === "C00532465");
    expect(rounds).toMatchObject({ committee_id: "C00946111", recipient_name: "ROUNDS FOR SENATE", amount: 1500, date: "2026-07-07" });
    expect(rounds!.pdf_url).toMatch(/^https:\/\/docquery\.fec\.gov\//);
    // A payment to a vendor carries no recipient committee id: it is returned, and no id is guessed for it.
    expect(r.rows.find((x) => x.recipient_name === "PAYPAL")?.recipient_committee_id).toBeNull();
  });

  it("is honest about a page cap: truncated, with the rows read and the count FEC gave", async () => {
    const r = await getDisbursements({ committeeId: "C00946111", twoYearPeriod: 2026, maxPages: 1 }, { fetchImpl: pages([]) });
    expect(r).toMatchObject({ status: "ok", truncated: { reason: "page_cap", fetched: 7, of: 118 } });
  });

  it("could not check when FEC does not answer", async () => {
    const r = await getDisbursements({ committeeId: "C00946111", twoYearPeriod: 2026 }, { fetchImpl: (async () => json("{}", 422)) as unknown as typeof fetch });
    expect(r).toMatchObject({ status: "could_not_check", source: "fec" });
  });
});
