import { readFileSync } from "node:fs";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { getUnlinkedJointGifts } from "@/lib/sources/fec";
import { resetHttpState } from "@/lib/sources/http";

// Real recordings (2026-12-18) of OpenFEC Schedule A: Anthropic-employer gifts to J committees, with the row's own committee record.
const fx = (id: string) => JSON.parse(readFileSync(`tests/fixtures/fec/schedule-a-joint-employer-anthropic-${id}.json`, "utf8")) as { results: Record<string, unknown>[] };
const json = (body: unknown) => new Response(JSON.stringify(body));
const EMPTY = { results: [], pagination: { last_indexes: null } };

beforeEach(() => { vi.stubEnv("FEC_API_KEY", "test-key-not-real"); resetHttpState(); });
afterEach(() => vi.unstubAllEnvs());

describe("getUnlinkedJointGifts", () => {
  it("asks for individuals' gifts by employer to J committees since the date, and keeps only committees whose own record names no candidate", async () => {
    const urls: URL[] = [];
    const page = { results: [...fx("C00772228").results, ...fx("C00487207").results], pagination: { last_indexes: null } };
    const r = await getUnlinkedJointGifts(
      { employers: ["ANTHROPIC"], twoYearPeriods: [2026], minDate: "2025-01-01" },
      { fetchImpl: (async (u: URL) => (urls.push(new URL(String(u))), json(page))) as unknown as typeof fetch },
    );
    const q = urls[0]!.searchParams;
    expect(q.get("contributor_employer")).toBe("ANTHROPIC");
    expect(q.get("recipient_committee_designation")).toBe("J");
    expect(q.get("is_individual")).toBe("true");
    expect(q.get("min_date")).toBe("2025-01-01");
    expect(q.get("two_year_transaction_period")).toBe("2026");
    expect(q.has("committee_id")).toBe(false);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(new Set(r.rows.map((x) => x.committee_id))).toEqual(new Set(["C00772228"]));
    expect(r.rows).toHaveLength(5); // the sixth recorded row is filed under "ANTHROPIC PBC", not asked here (decision 066)
    expect(r.rows.every((x) => x.contributor_employer === "ANTHROPIC")).toBe(true);
    expect(r.rows[0]).toMatchObject({ committee_name: "TEAM CRAMER", committee_designation: "J", committee_candidate_ids: [] });
  });

  it("a row whose committee record is missing is dropped, never guessed to be unlinked", async () => {
    const r = await getUnlinkedJointGifts(
      { employers: ["ANTHROPIC"], twoYearPeriods: [2026] },
      { fetchImpl: (async () => json({ results: fx("C00772228").results.map((x) => ({ ...x, committee: undefined })), pagination: { last_indexes: null } })) as unknown as typeof fetch },
    );
    expect(r.status).toBe("none");
  });

  it("one spelling or period that fails makes the whole read could-not-check", async () => {
    let n = 0;
    const r = await getUnlinkedJointGifts(
      { employers: ["ANTHROPIC", "ANTHROPIC PBC"], twoYearPeriods: [2026] },
      { sleepImpl: async () => {}, fetchImpl: (async () => (n++ === 0 ? json(EMPTY) : new Response("{}", { status: 500 }))) as unknown as typeof fetch },
    );
    expect(r.status).toBe("could_not_check");
  });

  it("a read cut short by the page cap with no row kept is a partial empty answer, never 'none'", async () => {
    // Recorded rows of a committee that names a candidate, so none is kept; the page says more follow and the cap is one page.
    const page = { results: fx("C00487207").results, pagination: { last_indexes: { last_index: "1" } } };
    const r = await getUnlinkedJointGifts(
      { employers: ["ANTHROPIC"], twoYearPeriods: [2026] },
      { maxPages: 1, fetchImpl: (async () => json(page)) as unknown as typeof fetch },
    );
    expect(r).toMatchObject({ status: "ok", rows: [], truncated: { fetched: 0, reason: "page_cap" } });
  });

  // Final review 10 (ledger Task 1b L16): a page whose every row FEC sent could not be read (no sub_id), with more pages left and
  // the cap reached, used to come back "none" from the page reader, so the cut was lost before this read saw it (rule 5).
  it("a capped page whose rows could not be read is partial, never 'none'", async () => {
    const page = { results: fx("C00772228").results.map((x) => ({ ...x, sub_id: null })), pagination: { last_indexes: { last_index: "1" } } };
    const r = await getUnlinkedJointGifts(
      { employers: ["ANTHROPIC"], twoYearPeriods: [2026] },
      { maxPages: 1, fetchImpl: (async () => json(page)) as unknown as typeof fetch },
    );
    expect(r).toMatchObject({ status: "ok", rows: [], truncated: { fetched: 0, reason: "page_cap" } });
  });
});
