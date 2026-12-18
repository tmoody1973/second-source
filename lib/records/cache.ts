import { and, desc, eq, gte, inArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { sourceRecords, syncRuns } from "@/lib/db/schema";
import type { RecordRef } from "@/lib/domain";
import type { SourceName, SourceResult, Truncated } from "@/lib/sources/result";

export type RecordSource = Exclude<SourceName, "legislators" | "govinfo">;

/** One filed record, kept with the URL the record itself carries. `url` is never built here. */
export type SourceRecord = {
  ref: RecordRef;
  source: RecordSource;
  nativeId: string;
  url: string;
  fetchedAt: string;
  payload: unknown;
};

export const refFor = (source: RecordSource, nativeId: string): RecordRef => `${source}:${nativeId}`;

export async function putRecords(db: Db, rows: readonly SourceRecord[]): Promise<void> {
  // One upsert per row: a prefetch is a few hundred rows, and each row keeps its own fetchedAt.
  for (const r of rows) {
    const v = { source: r.source, recordId: r.nativeId, ref: r.ref, url: r.url, payload: r.payload, fetchedAt: new Date(r.fetchedAt) };
    await db
      .insert(sourceRecords)
      .values(v)
      .onConflictDoUpdate({ target: sourceRecords.ref, set: { url: v.url, payload: v.payload, fetchedAt: v.fetchedAt } });
  }
}

type Row = typeof sourceRecords.$inferSelect;
const toSourceRecord = (r: Row): SourceRecord => ({
  ref: r.ref as RecordRef,
  source: r.source as RecordSource,
  nativeId: r.recordId,
  url: r.url,
  fetchedAt: r.fetchedAt.toISOString(),
  payload: r.payload,
});

export async function getRecord(db: Db, ref: RecordRef): Promise<SourceRecord | null> {
  const [row] = await db.select().from(sourceRecords).where(eq(sourceRecords.ref, ref)).limit(1);
  return row ? toSourceRecord(row) : null;
}

export async function getRecords(db: Db, refs: readonly RecordRef[]): Promise<ReadonlyMap<RecordRef, SourceRecord>> {
  if (refs.length === 0) return new Map();
  const found: SourceRecord[] = [];
  for (let i = 0; i < refs.length; i += 500) {
    const rows = await db.select().from(sourceRecords).where(inArray(sourceRecords.ref, refs.slice(i, i + 500)));
    found.push(...rows.map(toSourceRecord));
  }
  return new Map(found.map((r) => [r.ref, r]));
}

// What a finished query leaves in sync_runs.refs; status stays a plain word.
// `truncatedFetched`: how manifests saved before partial lists kept their reason marked a page cap.
type Manifest = { refs: readonly RecordRef[]; fetchedAt: string; truncated?: Truncated; truncatedFetched?: number };

/**
 * How long a list cut short because the source was busy is served from the cache (decision 036). lda.gov's busy replies asked for
 * waits of 38 to 46 s and its limit is per minute, so asking again within a few minutes meets the same wall and spends another
 * 120 or more requests; it posts new filings a few times a day, so a five-minute-old list is not stale. The list stays marked
 * partial and kept; Try again passes 0 and reads it again, and a whole read replaces it.
 */
export const BUSY_KEEP_MS = 5 * 60_000;

async function fromCache<T>(db: Db, key: { source: SourceName; query: string }, maxAgeHours: number, busyKeepMs: number): Promise<SourceResult<T> | null> {
  const cutoff = new Date(Date.now() - maxAgeHours * 3_600_000);
  const [run] = await db
    .select()
    .from(syncRuns)
    .where(and(eq(syncRuns.source, key.source), eq(syncRuns.query, key.query), inArray(syncRuns.status, ["ok", "none"]), gte(syncRuns.startedAt, cutoff)))
    .orderBy(desc(syncRuns.startedAt))
    .limit(1);
  return run ? served<T>(db, run, busyKeepMs) : null;
}

type Run = typeof syncRuns.$inferSelect;
async function served<T>(db: Db, run: Run, busyKeepMs: number): Promise<SourceResult<T> | null> {
  const m = run.refs as Manifest | null | undefined;
  if (!m) return null;
  // A list cut short because the source was busy is served only while it is kept; after that, or on Try again, it is read again.
  const busy = m.truncated?.reason === "source_busy";
  if (busy && !(run.startedAt.getTime() > Date.now() - busyKeepMs)) return null;
  if (run.status === "none") return { status: "none", fetchedAt: m.fetchedAt };
  const have = await getRecords(db, m.refs);
  const rows = m.refs.map((r) => have.get(r)?.payload as T | undefined);
  if (rows.some((r) => r === undefined)) return null; // a record went missing: fetch again
  return {
    status: "ok",
    rows: rows as T[],
    fetchedAt: m.fetchedAt,
    ...(m.truncated ? { truncated: m.truncated } : m.truncatedFetched !== undefined ? { truncated: { fetched: m.truncatedFetched, reason: "page_cap" as const } } : {}),
    ...(busy ? { kept: true as const } : {}),
  };
}

/**
 * One read, shared (ruling 3, 2026-12-18). The bill card and the agent run in two processes over one database and asked lda.gov for
 * the same list at the same moment; the model then waited about two minutes for a read the card had already made. A read in
 * progress is marked by its sync_runs row with status "running" (the column's default, so no migration), and a caller that finds
 * one for its key waits for it. A marker older than this was left by a read that died, and is ignored.
 */
export const RUNNING_MS = 5 * 60_000;

const keyIs = (key: { source: SourceName; query: string }) => and(eq(syncRuns.source, key.source), eq(syncRuns.query, key.query));

/** The oldest live marker for `key`, if any. */
async function inFlight(db: Db, key: { source: SourceName; query: string }): Promise<Run | null> {
  const [run] = await db
    .select()
    .from(syncRuns)
    .where(and(keyIs(key), eq(syncRuns.status, "running"), gte(syncRuns.startedAt, new Date(Date.now() - RUNNING_MS))))
    .orderBy(syncRuns.startedAt, syncRuns.id)
    .limit(1);
  return run ?? null;
}

/** Waits for the marked read to finish and serves what it saved; null when it failed, died or is gone (the caller reads itself). */
async function waitFor<T>(db: Db, id: string, pollMs: number): Promise<SourceResult<T> | null> {
  for (;;) {
    const [run] = await db.select().from(syncRuns).where(eq(syncRuns.id, id)).limit(1);
    if (!run || run.startedAt.getTime() < Date.now() - RUNNING_MS) return null;
    // A busy list from the read just waited for is fresh, whatever keeping this caller asked for.
    if (run.status === "ok" || run.status === "none") return served<T>(db, run, Number.POSITIVE_INFINITY);
    if (run.status !== "running") return null;
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

export async function cached<T>(
  db: Db,
  key: { source: SourceName; query: string },
  fetcher: () => Promise<SourceResult<T>>,
  toRecord: (row: T) => SourceRecord,
  maxAgeHours: number,
  busyKeepMs: number = BUSY_KEEP_MS,
  pollMs = 1_000,
): Promise<SourceResult<T>> {
  // Age 0 means "read it again": never from the cache, since a run saved in the same millisecond is not older than Date.now().
  const hit = maxAgeHours > 0 ? await fromCache<T>(db, key, maxAgeHours, busyKeepMs) : null;
  if (hit) return hit;

  // Mark this read, then defer to an older marked read of the same key if there is one (two callers that missed together).
  const [mine] = await db.insert(syncRuns).values({ source: key.source, query: key.query, status: "running" }).returning({ id: syncRuns.id });
  const id = mine!.id;
  const first = maxAgeHours > 0 ? await inFlight(db, key) : null;
  if (first && first.id !== id) {
    await db.delete(syncRuns).where(eq(syncRuns.id, id));
    const theirs = await waitFor<T>(db, first.id, pollMs);
    if (theirs) return theirs;
    return cached(db, key, fetcher, toRecord, 0, busyKeepMs, pollMs); // theirs failed: read for ourselves, now
  }
  // A finished run is dated when it finished, as before the marker: a busy list is kept five minutes from then.
  const finish = (v: Partial<Run>) => db.update(syncRuns).set({ ...v, startedAt: new Date() }).where(eq(syncRuns.id, id));

  let result: SourceResult<T>;
  try {
    result = await fetcher();
  } catch (e) {
    await finish({ status: "could_not_check" });
    throw e;
  }
  if (result.status === "could_not_check") {
    await finish({ rows: 0, status: "could_not_check" });
    return result;
  }
  if (result.status === "none") {
    const m: Manifest = { refs: [], fetchedAt: result.fetchedAt };
    await finish({ rows: 0, status: "none", refs: m });
    return result;
  }
  const records = result.rows.map(toRecord);
  await putRecords(db, records);
  const m: Manifest = {
    fetchedAt: result.fetchedAt,
    refs: records.map((r) => r.ref),
    ...(result.truncated ? { truncated: result.truncated } : {}),
  };
  await finish({ rows: records.length, status: "ok", refs: m });
  return result;
}
