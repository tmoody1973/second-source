import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  amountOf,
  applyAmendments,
  billMatches,
  getFiling,
  searchFilings,
  shortTitle,
  type LdaFiling,
} from "@/lib/sources/lda";

const fx = (p: string) => JSON.parse(readFileSync(`tests/fixtures/lda/${p}`, "utf8"));
const filing = (uuid: string) => fx(`filings/${uuid}.json`) as LdaFiling;

const VERIZON = "5892e365-0bf8-43f8-ab50-e215ddbdadc7";
const SPOTIFY = "9c77e617-034a-4699-9be7-ad87582b6061";
const RIAA = "00378105-c9a7-4056-9518-092b71a301a1";
const CHAMBER = "3754d07c-7ecc-4531-85c0-e4c3de7642a6";
beforeEach(() => vi.stubEnv("LDA_API_KEY", "test-key-not-real"));
afterEach(() => vi.unstubAllEnvs());

const mk = (over: Partial<LdaFiling>): LdaFiling => ({
  filing_uuid: "u", filing_type: "Q1", filing_year: 2026, filing_period: "first_quarter",
  dt_posted: "2026-04-20T00:00:00-04:00", registrant: { id: 1 }, client: { id: 2 }, ...over,
});

const s1367 = { congress: 119, type: "s", number: 1367 } as const;
const hr2794 = { congress: 119, type: "hr", number: 2794 } as const;

describe("searchFilings", () => {
  it("returns each filing_uuid once from a page with repeats", async () => {
    const page = fx("page-with-repeats.json");
    const all = page.results.map((r: LdaFiling) => r.filing_uuid);
    expect(new Set(all).size).toBeLessThan(all.length); // fixture really has repeats
    const r = await searchFilings(
      { filing_specific_lobbying_issues: '"artificial intelligence"', filing_year: 2026 },
      { fetchImpl: async () => new Response(JSON.stringify({ ...page, next: null })) },
    );
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    const ids = r.rows.map((f) => f.filing_uuid);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(0);
  });

  it("follows next links and stops at maxPages", async () => {
    let calls = 0;
    const r = await searchFilings(
      { client_name: "x" },
      {
        maxPages: 2,
        fetchImpl: async () => {
          calls++;
          return new Response(JSON.stringify({ next: "https://lda.gov/api/v1/filings/?page=9", results: [filing(RIAA)] }));
        },
      },
    );
    expect(calls).toBe(2);
    expect(r.status).toBe("ok");
  });

  it("with the count on page one, reads the other pages at once by number, and marks a count past the cap partial", async () => {
    const asked: string[] = [];
    let open = 0;
    let most = 0;
    const paged = (count: number) => async (u: URL | RequestInfo) => {
      const url = new URL(String(u));
      asked.push(url.searchParams.get("page") ?? "1");
      most = Math.max(most, ++open);
      await new Promise((r) => setTimeout(r, 20));
      open--;
      const n = Number(url.searchParams.get("page") ?? "1");
      return new Response(JSON.stringify({ count, next: n * 25 < count ? `https://lda.gov/api/v1/filings/?page=${n + 1}` : null, results: [mk({ filing_uuid: `u${n}` })] }));
    };
    const r = await searchFilings({ client_name: "x" }, { maxPages: 5, fetchImpl: paged(75) });
    expect(asked.sort()).toEqual(["1", "2", "3"]);
    expect(most).toBe(2); // pages 2 and 3 together
    expect(r.status === "ok" && r.rows.map((f) => f.filing_uuid).sort()).toEqual(["u1", "u2", "u3"]);
    expect(r.status === "ok" && r.truncated).toBeFalsy();
    asked.length = 0;
    const cut = await searchFilings({ client_name: "x" }, { maxPages: 2, fetchImpl: paged(1000) });
    expect(asked.sort()).toEqual(["1", "2"]);
    expect(cut).toMatchObject({ status: "ok", truncated: { reason: "page_cap" } });
  });

  // Job C (2026-12-17): a bill search asks lda.gov for its newest filings first. Every page is the same ordered list, by number,
  // so page 2 continues page 1; a filing posted mid-read pushes a row onto the next page, and that row is kept once.
  it("with an ordering, sends it on every page, numbers the pages of that ordered list, and keeps a row seen twice once", async () => {
    const asked: { page: string; ordering: string | null }[] = [];
    const fetchImpl = async (u: URL | RequestInfo) => {
      const url = new URL(String(u));
      const n = Number(url.searchParams.get("page") ?? "1");
      asked.push({ page: String(n), ordering: url.searchParams.get("ordering") });
      // Page 2 starts with page 1's last row: one filing was posted between the two reads.
      const rows = n === 1 ? [mk({ filing_uuid: "new1" }), mk({ filing_uuid: "new2" })] : [mk({ filing_uuid: "new2" }), mk({ filing_uuid: "old3" })];
      return new Response(JSON.stringify({ count: 50, next: n === 1 ? "https://lda.gov/api/v1/filings/?page=2" : null, results: rows }));
    };
    const r = await searchFilings({ filing_specific_lobbying_issues: '"H.R. 4346"', filing_year: 2022, ordering: "-dt_posted" }, { fetchImpl });
    expect(asked.map((a) => a.page).sort()).toEqual(["1", "2"]);
    expect(asked.every((a) => a.ordering === "-dt_posted")).toBe(true);
    expect(r.status === "ok" && r.rows.map((f) => f.filing_uuid).sort()).toEqual(["new1", "new2", "old3"]);
    expect(r.status === "ok" && r.truncated).toBeFalsy();
  });

  it("reads at most 4 pages at once, so a bill's 20-page searches do not flood lda.gov (security review minor 2)", async () => {
    let open = 0;
    let most = 0;
    const asked: string[] = [];
    const f = async (u: URL | RequestInfo) => {
      const url = new URL(String(u));
      asked.push(url.searchParams.get("page") ?? "1");
      most = Math.max(most, ++open);
      await new Promise((r) => setTimeout(r, 5));
      open--;
      const n = Number(url.searchParams.get("page") ?? "1");
      return new Response(JSON.stringify({ count: 500, next: n < 20 ? `https://lda.gov/api/v1/filings/?page=${n + 1}` : null, results: [mk({ filing_uuid: `u${n}` })] }));
    };
    const r = await searchFilings({ client_name: "x" }, { maxPages: 20, fetchImpl: f });
    expect(asked).toHaveLength(20);
    expect(most).toBe(4);
    expect(r.status === "ok" && r.rows).toHaveLength(20);
  });

  it("a page cap that leaves pages unread says the list is partial; the last page read is not", async () => {
    const page = (next: string | null) => async () => new Response(JSON.stringify({ next, results: [filing(RIAA)] }));
    const cut = await searchFilings({ client_name: "x" }, { maxPages: 2, fetchImpl: page("https://lda.gov/api/v1/filings/?page=9") });
    expect(cut).toMatchObject({ status: "ok", truncated: { fetched: 1, reason: "page_cap" } });
    const whole = await searchFilings({ client_name: "x" }, { maxPages: 2, fetchImpl: page(null) });
    expect(whole.status).toBe("ok");
    expect(whole.status === "ok" && whole.truncated).toBeFalsy();
  });

  describe("a later page the source would not answer (the CHIPS run, 2026-12-17)", () => {
    const busy = (failing: (page: number) => boolean, count = 100) => {
      const asked: number[] = [];
      const fetchImpl = async (u: URL | RequestInfo) => {
        const n = Number(new URL(String(u)).searchParams.get("page") ?? "1");
        asked.push(n);
        if (failing(n)) return new Response("{}", { status: 429, headers: { "Retry-After": "120" } });
        return new Response(JSON.stringify({ count, next: n * 25 < count ? `https://lda.gov/api/v1/filings/?page=${n + 1}` : null, results: [mk({ filing_uuid: `u${n}` }), mk({ filing_uuid: `u${n}` })] }));
      };
      return { asked, fetchImpl };
    };

    it("keeps every page already read and says how many results of how many were read", async () => {
      const { fetchImpl } = busy((n) => n === 3);
      const r = await searchFilings({ client_name: "x" }, { fetchImpl, sleepImpl: async () => {} });
      expect(r.status).toBe("ok");
      if (r.status !== "ok") return;
      expect(r.rows.map((f) => f.filing_uuid).sort()).toEqual(["u1", "u2", "u4"]);
      expect(r.truncated).toEqual({ fetched: 3, reason: "source_busy", read: 6, of: 100 });
    });

    it("sends no more pages once one fails, so a busy source is not asked again and again", async () => {
      const { asked, fetchImpl } = busy((n) => n === 2, 1000); // 40 pages
      const r = await searchFilings({ client_name: "x" }, { maxPages: 40, fetchImpl, sleepImpl: async () => {} });
      expect(r).toMatchObject({ status: "ok", truncated: { reason: "source_busy", of: 1000 } });
      expect(asked.length).toBeLessThan(10); // page 1, then at most the 4 in flight and the ones they had started
    });

    it("is could_not_check when the first page fails: nothing was read", async () => {
      const { fetchImpl } = busy((n) => n === 1);
      const r = await searchFilings({ client_name: "x" }, { fetchImpl, sleepImpl: async () => {} });
      expect(r).toMatchObject({ status: "could_not_check", reason: "rate_limited" });
    });

    it("following next links, keeps what was read before the failing page", async () => {
      const fetchImpl = async (u: URL | RequestInfo) => {
        const n = Number(new URL(String(u)).searchParams.get("page") ?? "1");
        if (n === 3) return new Response("{}", { status: 503 });
        return new Response(JSON.stringify({ next: `https://lda.gov/api/v1/filings/?page=${n + 1}`, results: [mk({ filing_uuid: `u${n}` })] }));
      };
      const r = await searchFilings({ client_name: "x" }, { maxPages: 5, fetchImpl, sleepImpl: async () => {} });
      expect(r).toMatchObject({ status: "ok", truncated: { fetched: 2, reason: "source_busy", read: 2 } });
      expect(r.status === "ok" && r.truncated && "of" in r.truncated).toBe(false);
    });
  });

  it("returns none for no results and never calls a foreign next host", async () => {
    const none = await searchFilings({ client_name: "x" }, { fetchImpl: async () => new Response(JSON.stringify({ results: [] })) });
    expect(none.status).toBe("none");
    const bad = await searchFilings(
      { client_name: "x" },
      { fetchImpl: async () => new Response(JSON.stringify({ next: "https://evil.example/", results: [filing(RIAA)] })) },
    );
    expect(bad.status).toBe("could_not_check");
  });

  it("does not read a 200 without results as no records", async () => {
    const r = await searchFilings({ client_name: "x" }, { fetchImpl: async () => new Response(JSON.stringify({ detail: "x" })) });
    expect(r).toMatchObject({ status: "could_not_check", source: "lda", reason: "server_error" });
  });

  it("does not call lda.gov without a key", async () => {
    vi.stubEnv("LDA_API_KEY", "");
    let called = false;
    const f = async () => { called = true; return new Response("{}"); };
    expect(await searchFilings({ client_name: "x" }, { fetchImpl: f })).toMatchObject({ status: "could_not_check", reason: "bad_request" });
    expect(await getFiling("abc", { fetchImpl: f })).toMatchObject({ status: "could_not_check", reason: "bad_request" });
    expect(called).toBe(false);
  });

  it("rejects filter names that are not verified", () => {
    // @ts-expect-error unknown filters silently return everything, so the type forbids them
    void searchFilings({ not_a_filter: "x" }, { fetchImpl: async () => new Response("{}") });
  });
});

describe("applyAmendments", () => {
  const radius = fx("radius-400599826.json") as LdaFiling[];
  const out = applyAmendments(radius);
  const byId = new Map(out.map((f) => [f.filing_uuid, f]));

  it("keeps the 1A amendment in place of the Q1 original", () => {
    const am = byId.get("0cbc32ed-55c5-4b5f-bede-4eeecc5de51f");
    expect(am?.filing_type).toBe("1A");
    expect(am?.income).toBe("30000.00");
    expect(am?.amends).toContain("cf029e6d-05a0-4451-9efa-8444890a9ec0");
    expect(byId.has("cf029e6d-05a0-4451-9efa-8444890a9ec0")).toBe(false);
  });

  it("leaves the registration untouched", () => {
    const ra = byId.get("f8e84a8c-bcf3-4a53-8e6b-f3ddc2e18f68");
    expect(ra?.filing_type).toBe("RA");
    expect(ra?.amends).toBeUndefined();
  });

  it("folds the 3A over its Q3 and leaves the 3T alone", () => {
    expect(byId.get("ecba7c55-ff91-445a-9d2e-0ae010da4866")?.amends).toEqual(["0413da81-bb93-49c5-9bed-e65a20660211"]);
    expect(byId.has("0413da81-bb93-49c5-9bed-e65a20660211")).toBe(false);
    expect(byId.has("4c0145e7-852a-454d-91b5-f6e10d7b5ad1")).toBe(true);
  });

  it("keeps the amendment even when the original was posted later", () => {
    const am = mk({ filing_uuid: "am", filing_type: "1A", dt_posted: "2026-05-01T00:00:00-04:00" });
    const q1 = mk({ filing_uuid: "q1", filing_type: "Q1", dt_posted: "2026-06-01T00:00:00-04:00" });
    const out = applyAmendments([q1, am]);
    expect(out.map((f) => f.filing_uuid)).toEqual(["am"]);
    expect(out[0].amends).toEqual(["q1"]);
  });

  it("never folds a termination into a quarterly report, but a termination amendment replaces its termination (Task 22 fix 3)", () => {
    const q1 = mk({ filing_uuid: "q1" });
    const am = mk({ filing_uuid: "am", filing_type: "1A", dt_posted: "2026-05-01T00:00:00-04:00" });
    const t = mk({ filing_uuid: "t", filing_type: "1T", dt_posted: "2026-06-01T00:00:00-04:00" });
    const ta = mk({ filing_uuid: "ta", filing_type: "1@", dt_posted: "2026-07-01T00:00:00-04:00" });
    expect(applyAmendments([q1, am, t, ta]).map((f) => f.filing_uuid).sort()).toEqual(["am", "ta"]);
  });

  it("a 4@ replaces its 4T, no-activity and mid-year and year-end codes included (codes from tests/fixtures/lda/filing-types.json)", () => {
    const q4 = { filing_period: "fourth_quarter" };
    const t = mk({ ...q4, filing_uuid: "4t", filing_type: "4T", income: "20000.00" });
    const ta = mk({ ...q4, filing_uuid: "4@", filing_type: "4@", income: "25000.00", dt_posted: "2027-02-01T00:00:00-05:00" });
    const out = applyAmendments([t, ta]);
    expect(out.map((f) => f.filing_uuid)).toEqual(["4@"]);
    expect(out[0]?.amends).toEqual(["4t"]);
    const yt = mk({ filing_period: "year_end", filing_uuid: "yt", filing_type: "YTY" });
    const ya = mk({ filing_period: "year_end", filing_uuid: "ya", filing_type: "Y@Y", dt_posted: "2027-02-01T00:00:00-05:00" });
    expect(applyAmendments([yt, ya]).map((f) => f.filing_uuid)).toEqual(["ya"]);
  });

  it("passes filings missing an identity field through unchanged", () => {
    const q1 = mk({ filing_uuid: "q1", client: undefined });
    const am = mk({ filing_uuid: "am", filing_type: "1A", client: undefined });
    const noPeriod = mk({ filing_uuid: "np", filing_period: undefined });
    const noPeriodAm = mk({ filing_uuid: "npa", filing_type: "1A", filing_period: undefined });
    const out = applyAmendments([q1, am, noPeriod, noPeriodAm]);
    expect(out).toEqual([q1, am, noPeriod, noPeriodAm]);
  });

  it("does not mutate its input", () => {
    expect(radius.some((f) => f.filing_uuid === "cf029e6d-05a0-4451-9efa-8444890a9ec0")).toBe(true);
    expect(radius.every((f) => f.amends === undefined)).toBe(true);
  });
});

describe("billMatches", () => {
  it("matches the filings that name the bill's own number", () => {
    expect(billMatches(filing(SPOTIFY), s1367)).toBe(true);
    expect(billMatches(filing(RIAA), s1367)).toBe(true);
    expect(billMatches(filing(VERIZON), hr2794)).toBe(true);
    expect(billMatches(filing(VERIZON), s1367)).toBe(false);
    expect(billMatches(filing(CHAMBER), s1367)).toBe(true);
    expect(billMatches(filing(CHAMBER), hr2794)).toBe(true);
  });

  it("is false outside the Congress", () => {
    for (const u of [SPOTIFY, RIAA, VERIZON, CHAMBER]) {
      expect(billMatches(filing(u), { ...s1367, congress: 118 })).toBe(false);
      expect(billMatches(filing(u), { ...hr2794, congress: 118 })).toBe(false);
    }
  });

  it("handles spellings and refuses longer numbers", () => {
    const f = (d: string): LdaFiling => ({ ...filing(RIAA), lobbying_activities: [{ description: d }] });
    for (const d of ["S. 4591", "S.4591", "S 4591", "see s. 4591."]) {
      expect(billMatches(f(d), { congress: 119, type: "s", number: 4591 })).toBe(true);
    }
    expect(billMatches(f("S. 45912"), { congress: 119, type: "s", number: 4591 })).toBe(false);
    expect(billMatches(f("H.R. 4591"), { congress: 119, type: "s", number: 4591 })).toBe(false);
    expect(billMatches(f("S.J. Res. 7"), { congress: 119, type: "sjres", number: 7 })).toBe(true);
    expect(billMatches(f("S. Res. 7"), { congress: 119, type: "sjres", number: 7 })).toBe(false);
  });
});

describe("billMatches boundaries", () => {
  const f = (d: string): LdaFiling => mk({ lobbying_activities: [{ description: d }] });
  it("does not match U.S. 1367 or a split number", () => {
    expect(billMatches(f("U.S. 1367"), s1367)).toBe(false);
    expect(billMatches(f("S. 136, 7"), { congress: 119, type: "s", number: 136 })).toBe(false);
    expect(billMatches(f("S. 136, 7"), { congress: 119, type: "s", number: 7 })).toBe(false);
    expect(billMatches(f("S. 136, and H.R. 5"), { congress: 119, type: "s", number: 136 })).toBe(true);
  });
});

describe("amountOf", () => {
  it("reports the Chamber filing as whole-filing expenses", () => {
    expect(amountOf(filing(CHAMBER))).toEqual({ usd: 16480000, kind: "expenses", label: "whole filing, all issues" });
  });
  it("reports income for a client-paid filing", () => {
    expect(amountOf(filing(RIAA))).toMatchObject({ usd: 50000, kind: "income" });
  });
});

describe("shortTitle", () => {
  // lda.gov's search reads "H.R. 2794/S. 1367" as one word, so a bill-number phrase misses it; its short title finds it.
  it("an Act's name without its year; never a long title, which would search half the register", () => {
    expect(shortTitle("NO FAKES Act of 2025")).toBe("NO FAKES Act");
    expect(shortTitle("TRAIN Act")).toBe("TRAIN Act");
    expect(shortTitle("A bill to amend title 35, United States Code, to prevent double patenting, and for other purposes.")).toBeNull();
    expect(shortTitle("Act")).toBeNull();
    expect(shortTitle("")).toBeNull();
    expect(shortTitle(undefined)).toBeNull();
  });
});
