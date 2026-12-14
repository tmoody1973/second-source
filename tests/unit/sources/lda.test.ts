import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  amountOf,
  applyAmendments,
  billMatches,
  searchFilings,
  type LdaFiling,
} from "@/lib/sources/lda";

const fx = (p: string) => JSON.parse(readFileSync(`tests/fixtures/lda/${p}`, "utf8"));
const filing = (uuid: string) => fx(`filings/${uuid}.json`) as LdaFiling;

const VERIZON = "5892e365-0bf8-43f8-ab50-e215ddbdadc7";
const SPOTIFY = "9c77e617-034a-4699-9be7-ad87582b6061";
const RIAA = "00378105-c9a7-4056-9518-092b71a301a1";
const CHAMBER = "3754d07c-7ecc-4531-85c0-e4c3de7642a6";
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

  it("returns none for no results and never calls a foreign next host", async () => {
    const none = await searchFilings({ client_name: "x" }, { fetchImpl: async () => new Response(JSON.stringify({ results: [] })) });
    expect(none.status).toBe("none");
    const bad = await searchFilings(
      { client_name: "x" },
      { fetchImpl: async () => new Response(JSON.stringify({ next: "https://evil.example/", results: [filing(RIAA)] })) },
    );
    expect(bad.status).toBe("could_not_check");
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

describe("amountOf", () => {
  it("reports the Chamber filing as whole-filing expenses", () => {
    expect(amountOf(filing(CHAMBER))).toEqual({ usd: 16480000, kind: "expenses", label: "whole filing, all issues" });
  });
  it("reports income for a client-paid filing", () => {
    expect(amountOf(filing(RIAA))).toMatchObject({ usd: 50000, kind: "income" });
  });
});
