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
