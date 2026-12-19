// The committee board cache (decision 064): one row per committee, company and Eastern day, holding the board's two reads (the
// money and the PAC evidence). The reads are the real committeeMoney and pacEvidence over the recordings (recorded.ts); the
// failing and page-capped states are the IN MEMORY ones recorded.ts labels. PGlite with the real migrations holds the table.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { committeeBoardCache } from "@/lib/db/schema";
import { committeeMoney, type MoneyDeps } from "@/lib/money/committee-money";
import { eq } from "drizzle-orm";
import { BOARD_CACHE_VERSION, getCachedBoard, getCachedSpellings, putCachedBoard, putCachedSpellings, putPrepaid, readFailed, takePrepaid, type BoardKey, type BoardReads } from "@/lib/money/cache";
import { companyBySlug } from "@/lib/money/companies";
import { resetHttpState } from "@/lib/sources/http";
import { deps, FOUR, Q, recordedEvidence, STATES } from "./recorded";

const KEY: BoardKey = { committeeCode: "SSBK", companySlug: "anthropic", day: "2026-12-18" };
const AT = new Date("2026-12-18T15:04:00Z");

let db: Db;
beforeAll(() => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
});
beforeEach(async () => {
  resetHttpState();
  db = await createTestDb();
}, 60_000);

const reads = async (state: Partial<MoneyDeps> = {}): Promise<BoardReads> => {
  const evidence = await recordedEvidence(companyBySlug("anthropic")!);
  return { money: await committeeMoney(Q, deps({ ...FOUR, ...state })), evidence: evidence! };
};

describe("getCachedBoard and putCachedBoard", { timeout: 60_000 }, () => {
  it("gives back what was put, with the time it was read", async () => {
    const r = await reads();
    expect(await putCachedBoard(db, KEY, r, AT)).toBe(true);
    const got = await getCachedBoard(db, KEY);
    expect(got).toEqual({ ...r, readAt: AT.toISOString() });
  });

  it("is a miss on another day, another committee or another company: a board is never served from a previous day", async () => {
    await putCachedBoard(db, KEY, await reads(), AT);
    expect(await getCachedBoard(db, { ...KEY, day: "2026-12-19" })).toBeNull();
    expect(await getCachedBoard(db, { ...KEY, committeeCode: "SSFI" })).toBeNull();
    expect(await getCachedBoard(db, { ...KEY, companySlug: "openai" })).toBeNull();
  });

  it("the key has the committee, the company and the day only: the PAC answer is never part of it", async () => {
    const r = await reads();
    await putCachedBoard(db, { ...KEY, ...({ answer: "yes" } as object) }, r, AT);
    expect(await getCachedBoard(db, { ...KEY, ...({ answer: "no" } as object) })).not.toBeNull();
    expect(Object.keys((await db.select().from(committeeBoardCache))[0]!).sort()).toEqual(["committeeCode", "companySlug", "createdAt", "day", "payload"]);
  });

  it("a corrupt row is a miss, and the next put replaces it", async () => {
    await db.insert(committeeBoardCache).values({ ...KEY, payload: { money: "not a board" } });
    expect(await getCachedBoard(db, KEY)).toBeNull();
    await db.insert(committeeBoardCache).values({ ...KEY, day: "2026-12-17", payload: { money: { committee: { code: "SSFI" }, members: [] }, evidence: { committee: { id: "C1" }, grade: "two_sources" } } });
    expect(await getCachedBoard(db, { ...KEY, day: "2026-12-17" })).toBeNull(); // another committee's money under this key
    const r = await reads();
    expect(await putCachedBoard(db, KEY, r, AT)).toBe(true);
    expect(await getCachedBoard(db, KEY)).toEqual({ ...r, readAt: AT.toISOString() });
  });

  it("a row stored at another version, or with none, is a miss and the next put replaces it; the current version is a hit", async () => {
    const r = await reads();
    const whole = { money: r.money, evidence: r.evidence };
    await db.insert(committeeBoardCache).values({ ...KEY, payload: whole, createdAt: AT }); // a row from before versions: none
    expect(await getCachedBoard(db, KEY)).toBeNull();
    await db.insert(committeeBoardCache).values({ ...KEY, day: "2026-12-17", payload: { ...whole, v: BOARD_CACHE_VERSION - 1 }, createdAt: AT });
    expect(await getCachedBoard(db, { ...KEY, day: "2026-12-17" })).toBeNull(); // an older version
    expect(await putCachedBoard(db, KEY, r, AT)).toBe(true);
    const [row] = await db.select().from(committeeBoardCache).where(eq(committeeBoardCache.day, KEY.day));
    expect((row!.payload as { v: unknown }).v).toBe(BOARD_CACHE_VERSION);
    expect(await getCachedBoard(db, KEY)).toEqual({ ...r, readAt: AT.toISOString() });
  });

  // Final review Minor: rows were never pruned. A put deletes every row from an earlier Eastern day (no read uses one: every key
  // holds its day), boards, spellings and tokens alike; today's rows, and a later day's, are never touched.
  it("a put prunes rows from days before its own, never its own day's or a later day's", async () => {
    const r = await reads();
    const old = { payload: { v: BOARD_CACHE_VERSION }, createdAt: AT };
    await db.insert(committeeBoardCache).values([
      { ...KEY, day: "2026-12-17", ...old },
      { committeeCode: "SSFI", companySlug: "openai", day: "2026-11-02", ...old },
      { committeeCode: "~employers", companySlug: "openai", day: "2026-12-17", ...old },
      { committeeCode: "SSFI", companySlug: "openai", day: "2026-12-18", ...old },
      { committeeCode: "SSFI", companySlug: "openai", day: "2026-12-19", ...old },
    ]);
    expect(await putCachedBoard(db, KEY, r, AT)).toBe(true);
    const left = (await db.select().from(committeeBoardCache)).map((x) => `${x.committeeCode}/${x.companySlug}/${x.day}`).sort();
    expect(left).toEqual(["SSBK/anthropic/2026-12-18", "SSFI/openai/2026-12-18", "SSFI/openai/2026-12-19"]);
  });

  it("a newer put replaces the row and its read time", async () => {
    const r = await reads();
    await putCachedBoard(db, KEY, r, AT);
    const later = new Date("2026-12-18T18:00:00Z");
    await putCachedBoard(db, KEY, r, later);
    expect((await getCachedBoard(db, KEY))?.readAt).toBe(later.toISOString());
    expect(await db.select().from(committeeBoardCache)).toHaveLength(1);
  });
});

describe("a read that could not be checked is never kept as if complete", { timeout: 60_000 }, () => {
  const failing = ["employeesUnread", "jointUnread", "pacUnread", "lobbyistsUnread", "committeesUnread", "oneLobbyistUnread", "unattributedUnread", "pacReceivedUnread"] as const;
  for (const state of failing) {
    it(`${state} (IN MEMORY): not kept, so the next press reads again`, async () => {
      const r = await reads(STATES[state]);
      expect(readFailed(r)).toBe(true);
      expect(await putCachedBoard(db, KEY, r, AT)).toBe(false);
      expect(await getCachedBoard(db, KEY)).toBeNull();
    });
  }

  it("PAC evidence a source could not read is not kept either", async () => {
    const r = await reads();
    const unread: BoardReads = { ...r, evidence: { ...r.evidence!, fec: { status: "could_not_check", reason: "rate_limited" }, unread: ["fec"], grade: "not_graded" } };
    expect(await putCachedBoard(db, KEY, unread, AT)).toBe(false);
  });

  it("a page-capped read (IN MEMORY) is kept with its partial marks, so the board still says partial", async () => {
    const r = await reads(STATES.pacPageCap);
    expect(JSON.stringify(r.money)).toContain('"partial":true');
    expect(await putCachedBoard(db, KEY, r, AT)).toBe(true);
    expect((await getCachedBoard(db, KEY))?.money).toEqual(r.money);
  });

  it("a seat with no FEC candidate id (IN MEMORY) is a fact of the roster, not a failed read: kept", async () => {
    const r = await reads(STATES.noCandidateId);
    expect(JSON.stringify(r.money)).toContain("no_candidate_id");
    expect(readFailed(r)).toBe(false);
    expect(await putCachedBoard(db, KEY, r, AT)).toBe(true);
  });
});

describe("a company resolved by its spellings (decision 066)", { timeout: 60_000 }, () => {
  it("its board has no PAC evidence (no PAC is set up): kept and given back with evidence null", async () => {
    const r = { ...(await reads()), evidence: null };
    const key = { ...KEY, companySlug: "set-0123456789abcdef01234567" };
    expect(await putCachedBoard(db, key, r, AT)).toBe(true);
    expect(await getCachedBoard(db, key)).toEqual({ ...r, readAt: AT.toISOString() });
  });

  it("the spellings found for a name are kept per name (case and spaces aside) and day, apart from every board row", async () => {
    const found = { status: "found" as const, spellings: [{ spelling: "RAVELRY", giftCount: 3 }], partial: null, fetchedAt: AT.toISOString() };
    expect(await putCachedSpellings(db, "Ravelry", "2026-12-18", found)).toBe(true);
    expect(await getCachedSpellings(db, " ravelry ", "2026-12-18")).toEqual(found);
    expect(await getCachedSpellings(db, "Ravelry", "2026-12-19")).toBeNull();
    expect(await getCachedSpellings(db, "Ravelry Yarn", "2026-12-18")).toBeNull();
    expect(await getCachedBoard(db, { committeeCode: "SSBK", companySlug: "ravelry", day: "2026-12-18" })).toBeNull();
  });

  it("an answer of none is kept (the source answered); could not check is never kept", async () => {
    expect(await putCachedSpellings(db, "Nobody Here", "2026-12-18", { status: "none", fetchedAt: AT.toISOString() })).toBe(true);
    expect(await getCachedSpellings(db, "Nobody Here", "2026-12-18")).toEqual({ status: "none", fetchedAt: AT.toISOString() });
    expect(await putCachedSpellings(db, "Ravelry", "2026-12-18", { status: "could_not_check", reason: "timeout" })).toBe(false);
    expect(await getCachedSpellings(db, "Ravelry", "2026-12-18")).toBeNull();
  });

  it("the one-build token a live resolver read leaves is taken once only, even by two requests at the same moment", async () => {
    const id = "0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e";
    expect(await takePrepaid(db, id, "2026-12-18")).toBe(false);
    await putPrepaid(db, id, "2026-12-18", AT);
    const both = await Promise.all([takePrepaid(db, id, "2026-12-18"), takePrepaid(db, id, "2026-12-18")]);
    expect(both.filter(Boolean)).toHaveLength(1);
    expect(await takePrepaid(db, id, "2026-12-18")).toBe(false);
  });

  it("a token is good only on the day its read was made: a later day's build pays its own slot", async () => {
    const id = "1c9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e";
    await putPrepaid(db, id, "2026-12-18", AT);
    expect(await takePrepaid(db, id, "2026-12-19")).toBe(false);
    expect(await takePrepaid(db, id, "2026-12-18")).toBe(true);
  });
});
