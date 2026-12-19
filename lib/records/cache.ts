import { and, desc, eq, gte, inArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { sourceRecords, syncRuns } from "@/lib/db/schema";
import type { RecordRef } from "@/lib/domain";
import type { SourceName, SourceResult, Truncated } from "@/lib/sources/result";
import { keepAlive } from "@/lib/http/keep-alive";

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
 * one for its key waits for it.
 *
 * Heartbeat (quality review 2): while a read runs, its process writes the time into the marker every HEARTBEAT_MS. A marker whose
 * last beat is older than STALE_MS was left by a read that died (a crash, a deploy, a frozen function), and is ignored: a waiter
 * falls back within a minute, and a long read that keeps beating is never taken for dead.
 * ponytail: the beat is kept in the running marker's `rows` column as epoch seconds (int4, good to 2038), so no migration; a
 * finished run's `rows` is its row count again. startedAt stays the marker's creation time, which orders two markers.
 */
export const HEARTBEAT_MS = 10_000;
export const STALE_MS = 45_000;
const beatNow = (): number => Math.floor(Date.now() / 1000);
const liveSince = (): number => Math.floor((Date.now() - STALE_MS) / 1000);

const keyIs = (key: { source: SourceName; query: string }) => and(eq(syncRuns.source, key.source), eq(syncRuns.query, key.query));

/** The oldest live marker for `key`, if any. */
async function inFlight(db: Db, key: { source: SourceName; query: string }): Promise<Run | null> {
  const [run] = await db
    .select()
    .from(syncRuns)
    .where(and(keyIs(key), eq(syncRuns.status, "running"), gte(syncRuns.rows, liveSince())))
    .orderBy(syncRuns.startedAt, syncRuns.id)
    .limit(1);
  return run ?? null;
}

/** Waits for the marked read to finish and serves what it saved; null when it failed, died or is gone (the caller reads itself).
 *  At `deadline` it serves what that read has saved so far, newest first and marked busy, or says it could not check in time. */
async function waitFor<T>(db: Db, id: string, pollMs: number, deadline: number): Promise<SourceResult<T> | null> {
  for (;;) {
    const [run] = await db.select().from(syncRuns).where(eq(syncRuns.id, id)).limit(1);
    if (!run || (run.status === "running" && run.rows < liveSince())) return null; // its read stopped beating: it died
    // A busy list from the read just waited for is fresh, whatever keeping this caller asked for.
    if (run.status === "ok" || run.status === "none") return served<T>(db, run, Number.POSITIVE_INFINITY);
    if (run.status !== "running") return null;
    if (Date.now() >= deadline) return (await soFar<T>(db, run)) ?? late(run.source as SourceName);
    await new Promise((r) => setTimeout(r, Math.min(pollMs, Math.max(1, deadline - Date.now()))));
  }
}

/** What a read still running has saved so far (its progress manifest), as a partial list; null when it has saved nothing. */
async function soFar<T>(db: Db, run: Run): Promise<SourceResult<T> | null> {
  const m = run.refs as Manifest | null | undefined;
  if (!m || m.refs.length === 0) return null;
  const r = await served<T>(db, { ...run, status: "ok" }, Number.POSITIVE_INFINITY);
  if (r?.status !== "ok") return null;
  return { status: "ok", rows: r.rows, fetchedAt: r.fetchedAt, ...(r.truncated ? { truncated: r.truncated } : {}) }; // not kept: still being read
}

const late = (source: SourceName): SourceResult<never> => ({ status: "could_not_check", source, reason: "timeout" });

/** Rows a read has so far, saved with its marker so a caller in another process can serve them at its deadline. */
export type Progress<T> = (rows: readonly T[]) => Promise<void>;

export async function cached<T>(
  db: Db,
  key: { source: SourceName; query: string },
  fetcher: (progress: Progress<T>) => Promise<SourceResult<T>>,
  toRecord: (row: T) => SourceRecord,
  maxAgeHours: number,
  busyKeepMs: number = BUSY_KEEP_MS,
  pollMs = 1_000,
  budgetMs = Number.POSITIVE_INFINITY,
): Promise<SourceResult<T>> {
  return read(db, key, fetcher, toRecord, maxAgeHours, busyKeepMs, pollMs, Date.now() + budgetMs);
}

/**
 * cached's read. `deadline` (decision 040): past it, a caller answers with what has been read so far, newest first and marked
 * busy, or "could not check" when nothing is in yet, and the read itself goes on and fills the cache for the next caller.
 */
async function read<T>(
  db: Db,
  key: { source: SourceName; query: string },
  fetcher: (progress: Progress<T>) => Promise<SourceResult<T>>,
  toRecord: (row: T) => SourceRecord,
  maxAgeHours: number,
  busyKeepMs: number,
  pollMs: number,
  deadline: number,
): Promise<SourceResult<T>> {
  // Age 0 means "read it again": never from the cache, since a run saved in the same millisecond is not older than Date.now().
  const hit = maxAgeHours > 0 ? await fromCache<T>(db, key, maxAgeHours, busyKeepMs) : null;
  if (hit) return hit;

  // Mark this read, then defer to an older live read of the same key if there is one (two callers that missed together). Age 0
  // (Try again) defers too: a read already running is reading now, so two quick Try agains make one fetch (quality review 2).
  const [mine] = await db.insert(syncRuns).values({ source: key.source, query: key.query, status: "running", rows: beatNow() }).returning({ id: syncRuns.id });
  const id = mine!.id;
  const first = await inFlight(db, key);
  if (first && first.id !== id) {
    await db.delete(syncRuns).where(eq(syncRuns.id, id));
    const theirs = await waitFor<T>(db, first.id, pollMs, deadline);
    if (theirs) return theirs;
    return read(db, key, fetcher, toRecord, 0, busyKeepMs, pollMs, deadline); // theirs failed: read for ourselves, now
  }
  const beat = setInterval(() => {
    db.update(syncRuns).set({ rows: beatNow() }).where(and(eq(syncRuns.id, id), eq(syncRuns.status, "running")))
      .catch((e: unknown) => console.error(`records: a read's heartbeat failed (${e instanceof Error ? e.name : "unknown"})`));
  }, HEARTBEAT_MS);
  beat.unref?.();
  // A finished run is dated when it finished, as before the marker: a busy list is kept five minutes from then.
  const finish = (v: Partial<Run>) => db.update(syncRuns).set({ ...v, startedAt: new Date() }).where(eq(syncRuns.id, id));

  let latest: readonly T[] = [];
  const saved = new Set<string>();
  const progress: Progress<T> = async (rows) => {
    latest = rows;
    const records = rows.map(toRecord);
    await putRecords(db, records.filter((r) => !saved.has(r.ref)));
    for (const r of records) saved.add(r.ref);
    const m: Manifest = { refs: records.map((r) => r.ref), fetchedAt: new Date().toISOString(), truncated: { fetched: records.length, reason: "source_busy" } };
    await db.update(syncRuns).set({ refs: m, rows: beatNow() }).where(and(eq(syncRuns.id, id), eq(syncRuns.status, "running")));
  };
  const whole = finished(db, finish, fetcher(progress), toRecord);
  whole.then(() => clearInterval(beat), () => clearInterval(beat));
  if (!Number.isFinite(deadline)) return whole;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const due = new Promise<"late">((r) => (timer = setTimeout(() => r("late"), Math.max(0, deadline - Date.now()))));
  const settled = await Promise.race([whole, due]);
  clearTimeout(timer);
  if (settled !== "late") return settled;
  whole.catch((e: unknown) => console.error(`records: a read past its caller's deadline failed (${e instanceof Error ? e.name : "unknown"})`));
  keepAlive(whole); // it fills the cache for the next caller; after the response, after() keeps it alive (quality review 3)
  if (latest.length === 0) return late(key.source);
  return { status: "ok", rows: latest, fetchedAt: new Date().toISOString(), truncated: { fetched: latest.length, reason: "source_busy" } };
}

/** Saves what a read returned with its marker, and returns it. */
async function finished<T>(db: Db, finish: (v: Partial<Run>) => Promise<unknown>, fetched: Promise<SourceResult<T>>, toRecord: (row: T) => SourceRecord): Promise<SourceResult<T>> {
  let result: SourceResult<T>;
  try {
    result = await fetched;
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
