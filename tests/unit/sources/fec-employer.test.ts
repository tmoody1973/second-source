import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCandidateCommittees, getEmployerGifts } from "@/lib/sources/fec";
import { resetHttpState } from "@/lib/sources/http";

// Real OpenFEC answers recorded 2026-12-18, trimmed to the fields read (tests/fixtures/fec/*).
const fx = (p: string) => readFileSync(`tests/fixtures/fec/${p}`, "utf8");
const json = (body: string, status = 200) => new Response(body, { status });
const EMPLOYER = fx("schedule-a-employer-anthropic-C00438713.json");
const noSleep = async () => {};
const EMPTY = JSON.stringify({ results: [], pagination: { last_indexes: null } });
/** OpenFEC sends last_indexes on its last page too; the next page is the empty one that ends the read. */
const thenEmpty = (body: string) => {
  let n = 0;
  return (async () => json(n++ % 2 === 0 ? body : EMPTY)) as unknown as typeof fetch;
};

beforeEach(() => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  resetHttpState();
});
afterEach(() => vi.unstubAllEnvs());

describe("getEmployerGifts", () => {
  it("asks for individuals giving to these committees whose filed employer matches, from the since date", async () => {
    const urls: URL[] = [];
    await getEmployerGifts(
      { committeeIds: ["C00438713"], employers: ["ANTHROPIC"], twoYearPeriods: [2026], minDate: "2025-01-01" },
      { fetchImpl: (async (u: URL) => (urls.push(new URL(String(u))), json(EMPLOYER))) as typeof fetch },
    );
    const p = urls[0]!.searchParams;
    expect(p.getAll("committee_id")).toEqual(["C00438713"]);
    expect(p.get("contributor_employer")).toBe("ANTHROPIC");
    expect(p.get("is_individual")).toBe("true");
    expect(p.get("two_year_transaction_period")).toBe("2026");
    expect(p.get("min_date")).toBe("2025-01-01");
  });

  it("keeps each row's employer exactly as filed and summarises the spellings it met", async () => {
    const r = await getEmployerGifts(
      { committeeIds: ["C00438713"], employers: ["ANTHROPIC", "ANTHROPIC PBC", "ANTHROPIC, PBC"], twoYearPeriods: [2026] },
      { fetchImpl: thenEmpty(EMPLOYER) },
    );
    expect(r.rows.map((x) => x.contributor_employer).sort()).toEqual(["ANTHROPIC", "ANTHROPIC", "ANTHROPIC PBC", "ANTHROPIC PBC", "ANTHROPIC, PBC"]);
    expect(r.employersAsFiled).toEqual([
      { employer: "ANTHROPIC", rows: 2 },
      { employer: "ANTHROPIC PBC", rows: 2 },
      { employer: "ANTHROPIC, PBC", rows: 1 },
    ]);
    expect(r.rows.every((x) => x.entity_type === "IND")).toBe(true);
    expect(r.checked).toEqual(["C00438713"]);
    expect(r.unchecked).toEqual([]);
  });

  it("returns the memo code, so a JFC memo line can be told from the gift itself", async () => {
    const r = await getEmployerGifts({ committeeIds: ["C00438713"], employers: ["ANTHROPIC", "ANTHROPIC PBC", "ANTHROPIC, PBC"], twoYearPeriods: [2026] }, { fetchImpl: thenEmpty(EMPLOYER) });
    expect(r.rows.filter((x) => x.memo_code === "X").map((x) => x.sub_id).sort()).toEqual(["4080420261541065027", "4080420261541065066"]);
  });

  it("drops a row on a committee it did not ask about (a conduit such as ActBlue) and any row that is not an individual", async () => {
    const j = JSON.parse(EMPLOYER);
    const first = j.results[0];
    j.results.push({ ...first, sub_id: "conduit-1", committee_id: "C00401224" }, { ...first, sub_id: "org-1", entity_type: "ORG" });
    const r = await getEmployerGifts({ committeeIds: ["C00438713"], employers: ["ANTHROPIC"], twoYearPeriods: [2026] }, { fetchImpl: thenEmpty(JSON.stringify(j)) });
    expect(r.rows.map((x) => x.sub_id)).not.toContain("conduit-1");
    expect(r.rows.map((x) => x.sub_id)).not.toContain("org-1");
  });

  it("sends at most 10 committee ids per call, each id once", async () => {
    const ids = Array.from({ length: 23 }, (_, i) => `C${String(i).padStart(8, "0")}`);
    const asked: string[][] = [];
    await getEmployerGifts(
      { committeeIds: ids, employers: ["ANTHROPIC"], twoYearPeriods: [2026] },
      { fetchImpl: (async (u: URL) => (asked.push(new URL(String(u)).searchParams.getAll("committee_id")), json(JSON.stringify({ results: [] })))) as typeof fetch },
    );
    expect(asked.map((a) => a.length)).toEqual([10, 10, 3]);
    expect(asked.flat().sort()).toEqual(ids);
  });

  it("one row found under two spellings is kept once", async () => {
    const r = await getEmployerGifts(
      { committeeIds: ["C00438713"], employers: ["ANTHROPIC", "ANTHROPIC PBC", "ANTHROPIC, PBC"], twoYearPeriods: [2026] },
      { fetchImpl: thenEmpty(EMPLOYER) },
    );
    expect(r.rows).toHaveLength(5); // each spelling's read returns the same five recorded rows
  });

  // Decision 066: FEC matches the employer by word prefix, so a read for "ANTHROPIC" also returns rows filed under "ANTHROPIC PBC"
  // and "ANTHROPIC, PBC". Only rows filed under a spelling that was asked count.
  it("keeps only rows filed under an asked spelling (case and spaces aside), dropping the look-alikes FEC returns", async () => {
    const r = await getEmployerGifts({ committeeIds: ["C00438713"], employers: ["anthropic"], twoYearPeriods: [2026] }, { fetchImpl: thenEmpty(EMPLOYER) });
    expect(r.rows.map((x) => x.contributor_employer)).toEqual(["ANTHROPIC", "ANTHROPIC"]);
    expect(r.employersAsFiled).toEqual([{ employer: "ANTHROPIC", rows: 2 }]);
  });

  it("says which committees were cut short by the page cap, and which could not be read", async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `C${String(i).padStart(8, "0")}`);
    const more = JSON.parse(EMPLOYER);
    more.pagination.last_indexes = { last_index: "1" };
    let call = 0;
    const r = await getEmployerGifts(
      { committeeIds: ids, employers: ["ANTHROPIC"], twoYearPeriods: [2026] },
      {
        maxPages: 1,
        sleepImpl: noSleep,
        fetchImpl: async () => (call++ === 0 ? json(JSON.stringify(more)) : json("{}", 422)),
      },
    );
    expect(r.truncated).toEqual(ids.slice(0, 10));
    expect(r.unchecked.flatMap((u) => u.committeeIds)).toEqual(ids.slice(10));
    expect(r.unchecked[0]?.reason).toMatchObject({ status: "could_not_check", source: "fec" });
    expect(r.checked).toEqual([]);
  });

  it("a batch that answered with nothing is checked, not unknown", async () => {
    const r = await getEmployerGifts({ committeeIds: ["C1"], employers: ["ANTHROPIC"], twoYearPeriods: [2026] }, { fetchImpl: async () => json(JSON.stringify({ results: [] })) });
    expect(r).toMatchObject({ rows: [], checked: ["C1"], unchecked: [], truncated: [] });
  });
});

describe("getCandidateCommittees", () => {
  it("joins the campaign and joint committees (by candidate) with the leadership PACs (by sponsor) for the cycle", async () => {
    const urls: URL[] = [];
    const r = await getCandidateCommittees(["S6VA00093", "S6NE00129", "H6IN03229", "S4IN00196"], 2026, {
      fetchImpl: (async (u: URL) => {
        const url = new URL(String(u));
        urls.push(url);
        return json(url.searchParams.has("sponsor_candidate_id") ? fx("committees-by-sponsor-2026.json") : fx("committees-by-candidate-2026.json"));
      }) as typeof fetch,
    });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(urls.every((u) => u.searchParams.get("cycle") === "2026")).toBe(true);
    expect(urls.map((u) => u.searchParams.getAll(u.searchParams.has("sponsor_candidate_id") ? "sponsor_candidate_id" : "candidate_id").length)).toEqual([4, 4]);
    const by = Object.fromEntries(r.rows.map((c) => [c.committee_id, c]));
    expect(by.C00438713).toMatchObject({ name: "FRIENDS OF MARK WARNER", designation: "P", link: "candidate", candidate_ids: ["S6VA00093"] });
    expect(by.C00577999?.candidate_ids).toEqual(["H6IN03229", "S4IN00196"]);
    expect(by.C00412791).toMatchObject({ name: "FORWARD TOGETHER PAC", designation: "D", link: "sponsor", candidate_ids: ["S6VA00093"] });
  });

  it("leaves out unauthorized (U) committees: only P, A, J and D can be the member's (ALSOPAC is U, recorded 2026-12-18)", async () => {
    const r = await getCandidateCommittees(["S4MD00327"], 2026, {
      fetchImpl: (async (u: URL) =>
        json(new URL(String(u)).searchParams.has("sponsor_candidate_id") ? fx("committees-by-sponsor-S4MD00327-2026.json") : JSON.stringify({ results: [], pagination: { pages: 1 } }))) as typeof fetch,
    });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.rows.map((c) => [c.committee_id, c.designation])).toEqual([["C00944017", "D"]]);
  });

  it("keeps an authorized (A) committee FEC files under the member's own candidate id (McCormick's C00800623, recorded 2026-12-18)", async () => {
    const r = await getCandidateCommittees(["S2PA00661"], 2026, {
      fetchImpl: (async (u: URL) =>
        json(new URL(String(u)).searchParams.has("sponsor_candidate_id") ? JSON.stringify({ results: [], pagination: { pages: 1 } }) : fx("committees-by-candidate-S2PA00661-2026.json"))) as typeof fetch,
    });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.rows.map((c) => [c.committee_id, c.designation, c.link, c.candidate_ids])).toEqual([
      ["C00800623", "A", "candidate", ["S2PA00661"]],
      ["C00851980", "P", "candidate", ["S2PA00661"]],
    ]);
  });

  it("leaves out an A committee that is not the member's own: found only by sponsor, or its record names another candidate", async () => {
    // Built in memory from the recorded McCormick A row; no such committee was found live (decision 055).
    const a = (JSON.parse(fx("committees-by-candidate-S2PA00661-2026.json")) as { results: Record<string, unknown>[] }).results[0]!;
    const empty = JSON.stringify({ results: [], pagination: { pages: 1 } });
    const sponsored = JSON.stringify({ results: [{ ...a, committee_id: "C00000001", candidate_ids: [], sponsor_candidate_ids: ["S2PA00661"] }], pagination: { pages: 1 } });
    const other = JSON.stringify({ results: [{ ...a, committee_id: "C00000002", candidate_ids: ["S0ZZ00000"] }], pagination: { pages: 1 } });
    for (const [bySponsor, byCandidate] of [[sponsored, empty], [empty, other]] as const) {
      const r = await getCandidateCommittees(["S2PA00661"], 2026, {
        fetchImpl: (async (u: URL) => json(new URL(String(u)).searchParams.has("sponsor_candidate_id") ? bySponsor : byCandidate)) as typeof fetch,
      });
      expect(r.status).toBe("none");
    }
  });

  it("a committee both lists return keeps its candidate link and designation, and gains the sponsor ids", async () => {
    // The sponsor page is built in memory from the recorded candidate row (no real committee was found in both lists).
    const cand = fx("committees-by-candidate-2026.json");
    const candRows = (JSON.parse(cand) as { results: Record<string, unknown>[] }).results;
    const warner = candRows.find((c) => c.committee_id === "C00438713")!;
    const sponsorPage = JSON.stringify({ results: [{ ...warner, candidate_ids: [], sponsor_candidate_ids: ["S6VA00093"] }], pagination: { pages: 1 } });
    const r = await getCandidateCommittees(["S6VA00093"], 2026, {
      fetchImpl: (async (u: URL) => json(new URL(String(u)).searchParams.has("sponsor_candidate_id") ? sponsorPage : cand)) as typeof fetch,
    });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.rows.find((c) => c.committee_id === "C00438713")).toMatchObject({ designation: "P", link: "candidate", candidate_ids: ["S6VA00093"] });
  });

  it("could not check when either list does not answer: a missing leadership PAC is not 'none'", async () => {
    const r = await getCandidateCommittees(["S6VA00093"], 2026, {
      fetchImpl: (async (u: URL) => (new URL(String(u)).searchParams.has("sponsor_candidate_id") ? json("{}", 422) : json(fx("committees-by-candidate-2026.json")))) as typeof fetch,
    });
    expect(r).toMatchObject({ status: "could_not_check", source: "fec" });
  });
});
