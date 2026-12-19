import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { sourceRecords, syncRuns } from "@/lib/db/schema";
import { BUSY_KEEP_MS, cached, getRecord, getRecords, putRecords, refFor, type SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";
import type { SourceResult } from "@/lib/sources/result";

const filing: LdaFiling & { filing_document_url: string } = JSON.parse(
  readFileSync("tests/fixtures/lda/filings/9c77e617-034a-4699-9be7-ad87582b6061.json", "utf8"),
);
const toRecord = (f: LdaFiling & { filing_document_url: string }): SourceRecord => ({
  ref: refFor("lda", f.filing_uuid),
  source: "lda",
  nativeId: f.filing_uuid,
  url: f.filing_document_url,
  fetchedAt: "2026-12-14T00:00:00.000Z",
  payload: f,
});
const ok = (rows: (typeof filing)[], extra: object = {}): SourceResult<typeof filing> => ({
  status: "ok",
  rows,
  fetchedAt: "2026-12-14T00:00:00.000Z",
  ...extra,
});
const key = { source: "lda" as const, query: "q1" };

let db: Db;
beforeAll(async () => {
  db = await createTestDb(); // one database for the file: building it runs every migration
}, 60_000);
beforeEach(async () => {
  await db.delete(syncRuns);
  await db.delete(sourceRecords);
});

describe("cached with no age allowed", () => {
  // T30a's flaky "a bill cached before summaries were kept is read again": a read at age 0 compared the run's start time with
  // Date.now(), so a run started in the same millisecond (the clock's grain) counted as fresh and the stale record came back.
  it("always fetches, even when a run was saved this very moment", async () => {
    await cached(db, key, async () => ok([filing]), toRecord, 24);
    const now = Date.now();
    const spy = vi.spyOn(Date, "now").mockReturnValue(now - 1_000); // the clock a moment behind the database's: the same race, made certain
    let calls = 0;
    try {
      await cached(db, key, async () => (calls++, ok([filing])), toRecord, 0);
    } finally {
      spy.mockRestore();
    }
    expect(calls).toBe(1);
  });
});

describe("records", () => {
  it("refFor builds a ref and never a URL", () => {
    expect(refFor("fec", "123")).toBe("fec:123");
  });

  it("an lda record's url equals its payload's filing_document_url", async () => {
    await putRecords(db, [toRecord(filing)]);
    const got = await getRecord(db, refFor("lda", filing.filing_uuid));
    expect(got?.url).toBe(filing.filing_document_url);
    expect((got?.payload as { filing_document_url: string }).filing_document_url).toBe(filing.filing_document_url);
  });

  it("putRecords upserts on ref", async () => {
    await putRecords(db, [toRecord(filing)]);
    await putRecords(db, [{ ...toRecord(filing), payload: { changed: true } }]);
    expect((await getRecord(db, refFor("lda", filing.filing_uuid)))?.payload).toEqual({ changed: true });
  });

  it("getRecords returns only refs that exist", async () => {
    await putRecords(db, [toRecord(filing)]);
    const map = await getRecords(db, [refFor("lda", filing.filing_uuid), refFor("lda", "missing")]);
    expect([...map.keys()]).toEqual([refFor("lda", filing.filing_uuid)]);
    expect((await getRecords(db, [])).size).toBe(0);
  });
});

describe("cached", () => {
  it("calls the fetcher once for two calls within maxAgeHours and returns the same rows", async () => {
    const fetcher = vi.fn(async () => ok([filing]));
    const a = await cached(db, key, fetcher, toRecord, 24);
    const b = await cached(db, key, fetcher, toRecord, 24);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(a.status).toBe("ok");
    expect(b).toMatchObject({ status: "ok", rows: [filing] });
  });

  it("fetches again once the entry is older than maxAgeHours", async () => {
    const fetcher = vi.fn(async () => ok([filing]));
    await cached(db, key, fetcher, toRecord, 24);
    await db.update(syncRuns).set({ startedAt: new Date(Date.now() - 25 * 3600_000) });
    await cached(db, key, fetcher, toRecord, 24);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("does not store could_not_check; the next call fetches again", async () => {
    const bad: SourceResult<typeof filing> = { status: "could_not_check", source: "lda", reason: "timeout" };
    const fetcher = vi.fn(async () => bad);
    expect(await cached(db, key, fetcher, toRecord, 24)).toEqual(bad);
    await cached(db, key, fetcher, toRecord, 24);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("caches none so an empty query is not re-asked", async () => {
    const fetcher = vi.fn(async (): Promise<SourceResult<typeof filing>> => ({ status: "none", fetchedAt: "2026-12-14T00:00:00.000Z" }));
    await cached(db, key, fetcher, toRecord, 24);
    const b = await cached(db, key, fetcher, toRecord, 24);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(b.status).toBe("none");
  });

  it("keeps truncated on a cached result", async () => {
    const fetcher = vi.fn(async () => ok([filing], { truncated: { fetched: 7, reason: "page_cap" } }));
    await cached(db, key, fetcher, toRecord, 24);
    const b = await cached(db, key, fetcher, toRecord, 24);
    expect(b).toMatchObject({ status: "ok", truncated: { fetched: 7, reason: "page_cap" } });
  });

  it("keeps a partial list's counts on a cached result", async () => {
    const cut = { fetched: 7, reason: "page_cap" as const, read: 1000, of: 1200 };
    const fetcher = vi.fn(async () => ok([filing], { truncated: cut }));
    await cached(db, key, fetcher, toRecord, 24);
    expect(await cached(db, key, fetcher, toRecord, 24)).toMatchObject({ status: "ok", truncated: cut });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  // Job D (2026-12-17): every ask of H.R. 4346 read it again and was late again. A list cut short because the source was busy is
  // kept five minutes, still marked partial and marked as kept; Try again (no keeping) reads it again.
  it("serves a list cut short by a busy source for five minutes, still partial, and says it was kept", async () => {
    const fetcher = vi.fn(async () => ok([filing], { truncated: { fetched: 1, reason: "source_busy", read: 25, of: 508 } }));
    const first = await cached(db, key, fetcher, toRecord, 24);
    expect(first).not.toHaveProperty("kept");
    const again = await cached(db, key, fetcher, toRecord, 24);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(again).toMatchObject({ status: "ok", truncated: { reason: "source_busy", read: 25, of: 508 }, kept: true, fetchedAt: "2026-12-14T00:00:00.000Z" });
    expect(BUSY_KEEP_MS).toBe(5 * 60_000);
  });

  it("past five minutes, or with no keeping (Try again), a busy list is read again; a whole read then replaces it", async () => {
    const busy = vi.fn(async () => ok([filing], { truncated: { fetched: 1, reason: "source_busy" } }));
    await cached(db, key, busy, toRecord, 24);
    await cached(db, key, busy, toRecord, 24, 0);
    expect(busy).toHaveBeenCalledTimes(2);
    await db.update(syncRuns).set({ startedAt: new Date(Date.now() - BUSY_KEEP_MS - 1000) });
    await cached(db, key, busy, toRecord, 24);
    expect(busy).toHaveBeenCalledTimes(3);
    const whole = vi.fn(async () => ok([filing]));
    await cached(db, key, whole, toRecord, 24, 0);
    const after = await cached(db, key, busy, toRecord, 24);
    expect(after).not.toHaveProperty("truncated");
    expect(busy).toHaveBeenCalledTimes(3);
  });

  it("reads a manifest saved before partial lists kept their reason as a page cap", async () => {
    await db.insert(syncRuns).values({ source: "lda", query: "old", rows: 1, status: "ok", refs: { refs: [refFor("lda", filing.filing_uuid)], fetchedAt: "2026-12-14T00:00:00.000Z", truncatedFetched: 7 } });
    await putRecords(db, [toRecord(filing)]);
    const r = await cached(db, { source: "lda", query: "old" }, vi.fn(), toRecord, 24);
    expect(r).toMatchObject({ status: "ok", truncated: { fetched: 7, reason: "page_cap" } });
  });

  it("keeps status a plain word and the manifest in refs", async () => {
    await cached(db, key, async () => ok([filing], { truncated: { fetched: 7, reason: "page_cap" } }), toRecord, 24);
    const [run] = await db.select().from(syncRuns);
    expect(run.status).toBe("ok");
    expect(run.refs).toMatchObject({ refs: [refFor("lda", filing.filing_uuid)], truncated: { fetched: 7, reason: "page_cap" } });
  });

  it("writes one sync_runs row per live fetch only", async () => {
    const fetcher = async () => ok([filing]);
    await cached(db, key, fetcher, toRecord, 24);
    await cached(db, key, fetcher, toRecord, 24);
    const runs = await db.select().from(syncRuns).where(eq(syncRuns.source, "lda"));
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ query: "q1", rows: 1 });
  });
});

// Ruling 3 (2026-12-18): the bill card and the agent asked lda.gov for the same H.R. 4346 list at the same time, and the model
// waited about two minutes for its own read. A read in progress is now marked in sync_runs (status "running", the column's own
// default: no migration), and a second caller for the same key waits for it and serves its result instead of reading again.
describe("one read, shared: a second caller waits for the read in progress", () => {
  const slow = (r: SourceResult<typeof filing>, ms = 60) => async () => (await new Promise((d) => setTimeout(d, ms)), r);

  it("two callers at once make one fetch; both get its rows, and one finished run is left", async () => {
    let calls = 0;
    const f = async () => (calls++, slow(ok([filing]))());
    const [a, b] = await Promise.all([cached(db, key, f, toRecord, 24, BUSY_KEEP_MS, 10), cached(db, key, f, toRecord, 24, BUSY_KEEP_MS, 10)]);
    expect(calls).toBe(1);
    expect(a.status === "ok" && a.rows.length).toBe(1);
    expect(b.status === "ok" && b.rows.length).toBe(1);
    const runs = await db.select().from(syncRuns);
    expect(runs.map((r) => r.status)).toEqual(["ok"]);
  });

  it("a busy list from the read it waited for is served, though a later caller with no keeping would read again", async () => {
    let calls = 0;
    const busy = ok([filing], { truncated: { fetched: 1, reason: "source_busy" } });
    const f = async () => (calls++, slow(busy)());
    const [, b] = await Promise.all([cached(db, key, f, toRecord, 24, BUSY_KEEP_MS, 10), cached(db, key, f, toRecord, 24, 0, 10)]);
    expect(calls).toBe(1);
    expect(b.status === "ok" && b.truncated?.reason).toBe("source_busy");
  });

  it("the read it waited for failed: the waiter reads for itself (a failed lookup is not a result)", async () => {
    let calls = 0;
    const f = async () => (calls++ === 0 ? slow({ status: "could_not_check", source: "lda", reason: "rate_limited" } as SourceResult<typeof filing>)() : ok([filing]));
    const [a, b] = await Promise.all([cached(db, key, f, toRecord, 24, BUSY_KEEP_MS, 10), cached(db, key, f, toRecord, 24, BUSY_KEEP_MS, 10)]);
    expect(calls).toBe(2);
    expect([a.status, b.status].sort()).toEqual(["could_not_check", "ok"]); // whichever marked first read first and failed
  });

  it("a marker left by a read that died (older than the wait) is ignored", async () => {
    await db.insert(syncRuns).values({ source: key.source, query: key.query, status: "running", startedAt: new Date(Date.now() - 10 * 60_000) });
    let calls = 0;
    const r = await cached(db, key, async () => (calls++, ok([filing])), toRecord, 24, BUSY_KEEP_MS, 10);
    expect(calls).toBe(1);
    expect(r.status).toBe("ok");
  });

  it("a marker whose read stopped beating is taken for dead in under a minute, by a caller with no budget (quality review 2)", async () => {
    // Started 20 s ago, last beat 60 s ago: the process that held it is gone. Before the heartbeat a waiter polled for 5 minutes.
    const beat = Math.floor((Date.now() - 60_000) / 1000);
    await db.insert(syncRuns).values({ source: key.source, query: key.query, status: "running", startedAt: new Date(Date.now() - 20_000), rows: beat });
    let calls = 0;
    const t = Date.now();
    const r = await cached(db, key, async () => (calls++, ok([filing])), toRecord, 24, BUSY_KEEP_MS, 10);
    expect(calls).toBe(1);
    expect(r.status).toBe("ok");
    expect(Date.now() - t).toBeLessThan(2_000);
  });

  it("a read that keeps beating is waited for, however long it has run (it is not taken for dead at five minutes)", async () => {
    const beat = Math.floor(Date.now() / 1000);
    const [m] = await db.insert(syncRuns).values({ source: key.source, query: key.query, status: "running", startedAt: new Date(Date.now() - 10 * 60_000), rows: beat }).returning({ id: syncRuns.id });
    let calls = 0;
    const waiting = cached(db, key, async () => (calls++, ok([])), toRecord, 24, BUSY_KEEP_MS, 10);
    await new Promise((d) => setTimeout(d, 60));
    await putRecords(db, [toRecord(filing)]);
    await db.update(syncRuns).set({ status: "ok", refs: { refs: [refFor("lda", filing.filing_uuid)], fetchedAt: "2026-12-14T00:00:00.000Z" } }).where(eq(syncRuns.id, m!.id));
    const r = await waiting;
    expect(calls).toBe(0);
    expect(r.status === "ok" && r.rows.length).toBe(1);
  });

  it("two Try agains at once (no age allowed) make one fetch: the second defers to the first's live read (quality review 2)", async () => {
    let calls = 0;
    const f = async () => (calls++, slow(ok([filing]))());
    const [a, b] = await Promise.all([cached(db, key, f, toRecord, 0, BUSY_KEEP_MS, 10), cached(db, key, f, toRecord, 0, BUSY_KEEP_MS, 10)]);
    expect(calls).toBe(1);
    expect(a.status === "ok" && b.status === "ok").toBe(true);
  });

  it("a fetcher that throws leaves no running marker behind", async () => {
    await expect(cached(db, key, async () => { throw new Error("boom"); }, toRecord, 24)).rejects.toThrow("boom");
    const runs = await db.select().from(syncRuns);
    expect(runs.some((r) => r.status === "running")).toBe(false);
  });
});

// Decision 040: the agent's search waited out lda.gov's Retry-After behind the card's read and the reply was cut off with an empty
// map. A caller with a time budget answers at its deadline with what has been read so far, and the read goes on to fill the cache.
describe("a read with a time budget", () => {
  const other = { ...filing, filing_uuid: "9c77e617-034a-4699-9be7-000000000001" };
  const pause = (ms: number) => new Promise((d) => setTimeout(d, ms));

  it("its own read past the budget: what it has read so far, marked busy; the read finishes and is saved whole", async () => {
    const f = async (progress: (rows: readonly (typeof filing)[]) => Promise<void>) => {
      await progress([filing]);
      await pause(250);
      return ok([filing, other]);
    };
    const r = await cached(db, key, f, toRecord, 24, BUSY_KEEP_MS, 10, 80);
    expect(r.status === "ok" && r.rows.map((x) => x.filing_uuid)).toEqual([filing.filing_uuid]);
    expect(r.status === "ok" && r.truncated?.reason).toBe("source_busy");
    await pause(400);
    const again = await cached(db, key, async () => ok([]), toRecord, 24);
    expect(again.status === "ok" && again.rows.length).toBe(2);
  });

  it("nothing read by the budget: could not check in time, and the read still fills the cache", async () => {
    const r = await cached(db, key, async () => (await pause(200), ok([filing])), toRecord, 24, BUSY_KEEP_MS, 10, 50);
    expect(r).toEqual({ status: "could_not_check", source: "lda", reason: "timeout" });
    await pause(350);
    const runs = await db.select().from(syncRuns);
    expect(runs.map((x) => x.status)).toEqual(["ok"]);
  });

  it("waiting on another caller's read: at the budget, the rows that read has saved so far, marked busy, not as kept", async () => {
    const slowRead = cached(db, key, async (progress) => {
      await progress([filing]);
      await pause(300);
      return ok([filing, other]);
    }, toRecord, 24, BUSY_KEEP_MS, 10);
    await pause(30); // the first caller has marked its read
    const r = await cached(db, key, async () => ok([]), toRecord, 24, BUSY_KEEP_MS, 10, 120);
    expect(r.status === "ok" && r.rows.map((x) => x.filing_uuid)).toEqual([filing.filing_uuid]);
    expect(r.status === "ok" && r.truncated?.reason).toBe("source_busy");
    expect(r.status === "ok" && r.kept).toBeUndefined();
    const whole = await slowRead;
    expect(whole.status === "ok" && whole.rows.length).toBe(2);
  });

  it("with no budget, a caller waits for the whole read as before", async () => {
    const r = await cached(db, key, async (progress) => (await progress([filing]), await pause(100), ok([filing, other])), toRecord, 24);
    expect(r.status === "ok" && r.rows.length).toBe(2);
    expect(r.status === "ok" && r.truncated).toBeUndefined();
  });
});
