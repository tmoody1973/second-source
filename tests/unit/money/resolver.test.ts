// The any-company resolver (Task 11, decision 066): FEC's employer summary (Schedule A by_employer) is read ONLY to find the
// spellings an employer is filed under; its dollar totals never leave the read, and every figure on a board is still a sum of the
// filings it lists. Real data: tests/fixtures/fec/by-employer-anthropic-2026-page{1,8}.json, read live on 2026-12-19. Cases the
// real response does not contain (a look-alike that is not the company's, a failed read) are IN MEMORY and say so.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findEmployerSpellings, checkTicked, resolvedCompany, resolvedSlug, tickedByDefault, MAX_TICKED, MAX_SPELLING_CHARS } from "@/lib/money/resolver";
import { filedUnder, getEmployerGifts } from "@/lib/sources/fec";
import { resetHttpState } from "@/lib/sources/http";
import { fx, json } from "./recorded";

const PAGE1 = fx("fec/by-employer-anthropic-2026-page1.json");
const PAGE8 = fx("fec/by-employer-anthropic-2026-page8.json");
const asked: URL[] = [];
/** The recordings, by the page asked: page 1 and page 8 are real; nothing else was recorded. */
const recorded = (async (u: URL) => {
  const url = new URL(String(u));
  asked.push(url);
  const page = url.searchParams.get("page") ?? "1";
  if (page === "1") return json(PAGE1);
  if (page === "8") return json(PAGE8);
  throw new Error(`page ${page} was not recorded`);
}) as unknown as typeof fetch;

/** IN MEMORY: an employer summary shaped as FEC sends it, for cases the live response does not hold. Not real FEC data. */
const inMemory = (rows: { employer: string; count: number; total: number; committee_id?: string }[], pages = 1) =>
  (async () => json(JSON.stringify({ pagination: { count: rows.length, page: 1, pages, per_page: 100 }, results: rows.map((r) => ({ committee_id: "C00000001", cycle: 2026, ...r })) }))) as unknown as typeof fetch;

beforeEach(() => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  resetHttpState();
  asked.length = 0;
});

describe("findEmployerSpellings", () => {
  it("asks FEC's employer summary for the name and cycle, sorted by count, and gives each spelling FEC's gift count (real data)", async () => {
    const r = await findEmployerSpellings("Anthropic", { fetchImpl: recorded, cycle: 2026, maxPages: 1 });
    expect(asked).toHaveLength(1);
    expect(asked[0]!.pathname).toBe("/v1/schedules/schedule_a/by_employer/");
    expect(asked[0]!.searchParams.get("employer")).toBe("Anthropic");
    expect(asked[0]!.searchParams.get("cycle")).toBe("2026");
    expect(asked[0]!.searchParams.get("sort")).toBe("-count");
    expect(r.status).toBe("found");
    if (r.status !== "found") return;
    // Summed over every committee row of page 1, alphabetical (never ranked).
    expect(r.spellings).toEqual([
      { spelling: "ANTHROPIC", giftCount: 1725 },
      { spelling: "ANTHROPIC PBC", giftCount: 135 },
      { spelling: "ANTHROPIC, PBC", giftCount: 54 },
    ]);
    expect(r.partial).toEqual({ read: 100, of: 712 }); // 8 pages listed, 1 read: said, never hidden
  });

  it("never carries a dollar figure: the summary's totals are dropped at the read (real data)", async () => {
    const r = await findEmployerSpellings("Anthropic", { fetchImpl: recorded, cycle: 2026, maxPages: 1 });
    const totals = (JSON.parse(PAGE1) as { results: { total: number }[] }).results.map((x) => x.total);
    const text = JSON.stringify(r);
    expect(text).not.toMatch(/total|amount|usd/i);
    for (const t of totals) expect(text).not.toContain(String(t));
  });

  it("reads further pages up to its cap and stops when FEC has no more", async () => {
    let n = 0;
    const two = (async (u: URL) => {
      n += 1;
      const page = Number(new URL(String(u)).searchParams.get("page") ?? "1");
      // IN MEMORY: two pages, not real FEC data.
      return json(JSON.stringify({ pagination: { count: 2, page, pages: 2, per_page: 1 }, results: [{ committee_id: "C00000001", cycle: 2026, employer: page === 1 ? "RAVELRY" : "RAVELRY LLC", count: 3, total: 1 }] }));
    }) as unknown as typeof fetch;
    const r = await findEmployerSpellings("Ravelry", { fetchImpl: two, cycle: 2026, maxPages: 3 });
    expect(n).toBe(2);
    expect(r).toMatchObject({ status: "found", partial: null, spellings: [{ spelling: "RAVELRY", giftCount: 3 }, { spelling: "RAVELRY LLC", giftCount: 3 }] });
  });

  it("an empty answer is none (the source answered), a failed read is could_not_check, never none", async () => {
    const empty = (async () => json(JSON.stringify({ pagination: { count: 0, page: 1, pages: 0, per_page: 100 }, results: [] }))) as unknown as typeof fetch;
    expect((await findEmployerSpellings("Ravelry", { fetchImpl: empty, cycle: 2026 })).status).toBe("none");
    const down = (async () => new Response("no", { status: 500 })) as unknown as typeof fetch;
    const failed = await findEmployerSpellings("Ravelry", { fetchImpl: down, cycle: 2026, sleepImpl: async () => undefined });
    expect(failed.status).toBe("could_not_check");
  });

  it("a later page that fails keeps what was read and says the read is partial, never could_not_check or complete", async () => {
    const r = await findEmployerSpellings("Anthropic", { fetchImpl: recorded, cycle: 2026, maxPages: 3, sleepImpl: async () => undefined });
    // page 2 was never recorded: the fetch throws, which the reader treats as a dropped connection
    expect(r).toMatchObject({ status: "found", partial: { read: 100, of: 712 } });
  });

  it("with no FEC key it could not check (no request sent)", async () => {
    vi.stubEnv("FEC_API_KEY", "");
    expect((await findEmployerSpellings("Anthropic", { fetchImpl: recorded, cycle: 2026 })).status).toBe("could_not_check");
    expect(asked).toHaveLength(0);
  });
});

describe("tickedByDefault: the existing name rule (lda.ts isCompany: as written, or by name family, decision 038)", () => {
  it("ticks the spelling equal to the company; the family rule sets aside Inc, Corp, LLC and the like, nothing else", () => {
    expect(tickedByDefault("Anthropic", "ANTHROPIC")).toBe(true);
    expect(tickedByDefault("Ravelry", "RAVELRY, LLC")).toBe(true);
    expect(tickedByDefault("Ravelry", "THE RAVELRY INC.")).toBe(true);
    // PBC is not one of decision 038's endings: listed unticked, the person decides (real spellings from the live read).
    expect(tickedByDefault("Anthropic", "ANTHROPIC PBC")).toBe(false);
    expect(tickedByDefault("Anthropic", "ANTHROPIC, PBC")).toBe(false);
  });

  it("IN MEMORY look-alikes FEC can return for a word are listed unticked: 'PHILANTHROPIC FOUNDATION' is not 'ANTHROPIC'", async () => {
    const r = await findEmployerSpellings("Anthropic", { fetchImpl: inMemory([{ employer: "PHILANTHROPIC FOUNDATION", count: 4, total: 9 }, { employer: "ANTHROPIC", count: 2, total: 5 }]), cycle: 2026 });
    expect(r.status).toBe("found");
    if (r.status !== "found") return;
    expect(r.spellings.map((s) => [s.spelling, tickedByDefault("Anthropic", s.spelling)])).toEqual([["ANTHROPIC", true], ["PHILANTHROPIC FOUNDATION", false]]);
  });
});

describe("checkTicked: the server's check on spellings a browser sends (decision 066 trust rule)", () => {
  it("keeps each spelling once, trimmed, in a stable order, so two orders of one set are one set", () => {
    expect(checkTicked([" ANTHROPIC PBC", "ANTHROPIC", "ANTHROPIC"])).toEqual({ ok: true, spellings: ["ANTHROPIC", "ANTHROPIC PBC"] });
    expect(checkTicked(["ANTHROPIC", "ANTHROPIC PBC"])).toEqual(checkTicked(["ANTHROPIC PBC", "ANTHROPIC"]));
  });

  it("refuses an empty set, too many, too long, blank, or control characters, each with a plain line", () => {
    const refused = (xs: string[]) => { const r = checkTicked(xs); return r.ok ? null : r.message; };
    expect(refused([])).toMatch(/Tick at least one spelling/);
    expect(refused(Array.from({ length: MAX_TICKED + 1 }, (_, i) => `NAME ${i}`))).toMatch(new RegExp(`at most ${MAX_TICKED}`));
    expect(refused(["A".repeat(MAX_SPELLING_CHARS + 1)])).toMatch(/too long/);
    expect(refused(["   "])).toMatch(/blank/);
    expect(refused(["ANTHROPIC\u0000"])).toMatch(/cannot be read/);
    expect(refused(["ANTHROPIC\nPBC"])).toMatch(/cannot be read/);
  });
});

describe("the resolved company and its cache key", () => {
  it("is keyed by the name and the ticked set: order does not matter, any change in the set changes the key", () => {
    const a = resolvedSlug("Anthropic", ["ANTHROPIC", "ANTHROPIC PBC"]);
    expect(resolvedSlug("Anthropic", ["ANTHROPIC PBC", "ANTHROPIC"])).toBe(a);
    expect(resolvedSlug("anthropic", ["ANTHROPIC", "ANTHROPIC PBC"])).toBe(a); // the name's case aside
    expect(resolvedSlug("Anthropic", ["ANTHROPIC"])).not.toBe(a);
    expect(resolvedSlug("Anthropic", ["ANTHROPIC", "ANTHROPIC PBC", "ANTHROPIC, PBC"])).not.toBe(a);
    expect(resolvedSlug("Anthropix", ["ANTHROPIC", "ANTHROPIC PBC"])).not.toBe(a);
    expect(a).toMatch(/^set-[0-9a-f]{24}$/); // never a confirmed company's slug
  });

  it("reads exactly the ticked spellings, the typed name as its lobbying client name, and no PAC", () => {
    const c = resolvedCompany("Ravelry", ["RAVELRY LLC", "RAVELRY"]);
    expect(c).toEqual({ slug: resolvedSlug("Ravelry", ["RAVELRY", "RAVELRY LLC"]), label: "Ravelry", clientName: "Ravelry", clientNames: ["Ravelry"], employerSpellings: ["RAVELRY", "RAVELRY LLC"] });
    expect(c.candidatePac).toBeUndefined();
  });
});

describe("employer gift rows count only under the spellings asked, as filed (filedUnder)", () => {
  it("case and spaces aside, never a word match", () => {
    const f = filedUnder(["ANTHROPIC"]);
    expect(f("ANTHROPIC")).toBe(true);
    expect(f("anthropic ")).toBe(true);
    expect(f("ANTHROPIC PBC")).toBe(false);
    expect(f(null)).toBe(false);
  });

  it("a read asked only for ANTHROPIC drops the ANTHROPIC PBC rows FEC returns with it (real recording)", async () => {
    const rec = fx("fec/schedule-a-employer-anthropic-C00438713.json");
    const once = (async (u: URL) => json(new URL(String(u)).searchParams.get("last_index") ? JSON.stringify({ results: [], pagination: { last_indexes: null } }) : rec)) as unknown as typeof fetch;
    const filed = (JSON.parse(rec) as { results: { contributor_employer: string; committee_id: string; entity_type: string }[] }).results;
    expect(new Set(filed.map((r) => r.contributor_employer)).size).toBeGreaterThan(0);
    const g = await getEmployerGifts({ committeeIds: ["C00438713"], employers: ["ANTHROPIC"], twoYearPeriods: [2026] }, { fetchImpl: once });
    expect(g.rows.every((r) => r.contributor_employer === "ANTHROPIC")).toBe(true);
    expect(g.employersAsFiled.map((e) => e.employer)).toEqual(g.rows.length > 0 ? ["ANTHROPIC"] : []);
  });
});

describe("a confirmed client set in the board's key (decision 067)", () => {
  it("the slug changes with the confirmed lda.gov client ids, in any order, and no ids is the same slug as before", () => {
    const base = resolvedSlug("Anthropic", ["ANTHROPIC"]);
    expect(resolvedSlug("Anthropic", ["ANTHROPIC"], [])).toBe(base);
    expect(resolvedSlug("Anthropic", ["ANTHROPIC"], [72378, 54583])).toBe(resolvedSlug("Anthropic", ["ANTHROPIC"], [54583, 72378]));
    expect(resolvedSlug("Anthropic", ["ANTHROPIC"], [72378])).not.toBe(base);
  });

  it("the resolved company carries the confirmed client ids, and its slug encodes them", () => {
    const c = resolvedCompany("Anthropic", ["ANTHROPIC"], [72378]);
    expect(c.clientIds).toEqual([72378]);
    expect(c.slug).toBe(resolvedSlug("Anthropic", ["ANTHROPIC"], [72378]));
    expect(resolvedCompany("Anthropic", ["ANTHROPIC"]).clientIds).toBeUndefined();
  });
});
