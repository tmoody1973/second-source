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

async function fromCache<T>(db: Db, key: { source: SourceName; query: string }, maxAgeHours: number): Promise<SourceResult<T> | null> {
  const cutoff = new Date(Date.now() - maxAgeHours * 3_600_000);
  const [run] = await db
    .select()
    .from(syncRuns)
    .where(and(eq(syncRuns.source, key.source), eq(syncRuns.query, key.query), inArray(syncRuns.status, ["ok", "none"]), gte(syncRuns.startedAt, cutoff)))
    .orderBy(desc(syncRuns.startedAt))
    .limit(1);
  const m = run?.refs as Manifest | null | undefined;
  if (!run || !m) return null;
  // A list cut short because the source was busy is never served again: asking again (Try again) reads it again.
  if (m.truncated?.reason === "source_busy") return null;
  if (run.status === "none") return { status: "none", fetchedAt: m.fetchedAt };
  const have = await getRecords(db, m.refs);
  const rows = m.refs.map((r) => have.get(r)?.payload as T | undefined);
  if (rows.some((r) => r === undefined)) return null; // a record went missing: fetch again
  return {
    status: "ok",
    rows: rows as T[],
    fetchedAt: m.fetchedAt,
    ...(m.truncated ? { truncated: m.truncated } : m.truncatedFetched !== undefined ? { truncated: { fetched: m.truncatedFetched, reason: "page_cap" as const } } : {}),
  };
}

export async function cached<T>(
  db: Db,
  key: { source: SourceName; query: string },
  fetcher: () => Promise<SourceResult<T>>,
  toRecord: (row: T) => SourceRecord,
  maxAgeHours: number,
): Promise<SourceResult<T>> {
  // Age 0 means "read it again": never from the cache, since a run saved in the same millisecond is not older than Date.now().
  const hit = maxAgeHours > 0 ? await fromCache<T>(db, key, maxAgeHours) : null;
  if (hit) return hit;

  const result = await fetcher();
  if (result.status === "could_not_check") {
    await db.insert(syncRuns).values({ source: key.source, query: key.query, rows: 0, status: "could_not_check" });
    return result;
  }
  if (result.status === "none") {
    const m: Manifest = { refs: [], fetchedAt: result.fetchedAt };
    await db.insert(syncRuns).values({ source: key.source, query: key.query, rows: 0, status: "none", refs: m });
    return result;
  }
  const records = result.rows.map(toRecord);
  await putRecords(db, records);
  const m: Manifest = {
    fetchedAt: result.fetchedAt,
    refs: records.map((r) => r.ref),
    ...(result.truncated ? { truncated: result.truncated } : {}),
  };
  await db.insert(syncRuns).values({ source: key.source, query: key.query, rows: records.length, status: "ok", refs: m });
  return result;
}
