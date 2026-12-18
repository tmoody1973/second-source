// The bill card's two reads, each with its own wait, so a slow count never holds up the record:
// - The Congress.gov record, through the record cache under the agent's own get_bill key, so a bill read once is read from the
//   cache for a day. A record cached before the card kept summaries is read again.
// - Every lobbying filing that names the bill in its Congress (billFilings: every spelling and the short title from that record,
//   both years, every page, amendments applied), through the record cache under the key the agent's bill search shares. The
//   bars count these and nothing less: a partial list, a source that did not answer, or a count still running past the card's wait is "not counted", never a chart.
// A read that fails, throws or takes too long gives "could not check" or "not counted"; the rest of the card is still written.
import { billCacheKey, billFilings, billRecord, filingRecord, type ToolDeps } from "@/lib/agent/tools";
import { factRows } from "@/lib/panel/rows";
import { cached } from "@/lib/records/cache";
import type { CongressBill } from "@/lib/sources/congress";
import { applyAmendments, parseBillId, type BillRef, type LdaFiling } from "@/lib/sources/lda";
import { cachedFor } from "@/lib/map/tap-context";
import type { FactRow } from "@/lib/panel/facts";
import type { Truncated } from "@/lib/sources/result";
import type { BillLobbying, BillResult, BusyRead } from "./card";
import { keepAlive } from "@/lib/http/keep-alive";

const MAX_AGE_HOURS = 24;
const TIMEOUT_MS = 8_000;

export type BillLoad = { readonly bill: BillResult; readonly lobbying: BillLobbying };
export type BillLoader = (nodeId: string) => Promise<BillLoad | null>;
/** The two reads as they land: a first answer sends the record before the count (lib/ask/card-stream.ts). */
/** `lobbying` settles by the card's own wait ("late" after it); `uncapped`, when given, is the same count with no wait of its
 *  own, for a first answer whose model could not answer (Job D): its map is drawn from the count, so it waits for it. */
export type CardStages = { readonly bill: Promise<BillResult>; readonly lobbying: Promise<BillLobbying>; readonly uncapped?: Promise<BillLobbying> };
export type BillStages = (nodeId: string) => CardStages | null;

const why = (e: unknown): string => (e instanceof Error ? e.constructor.name : typeof e);

/** Resolves to `late` after `ms`; the work itself keeps running, so a slow read still fills the cache for the next open. */
async function within<T>(work: Promise<T>, ms: number, late: T, failed: T, label: string): Promise<T> {
  return capped(guard(work, failed, label), ms, late);
}

/** The work, or `failed` (logged by class) if it throws. */
const guard = <T>(work: Promise<T>, failed: T, label: string): Promise<T> =>
  work.catch((e: unknown) => {
    console.error(`bill card: ${label} failed (${why(e)})`);
    return failed;
  });

/** The guarded work, or `late` after `ms`; the work keeps running. */
async function capped<T>(guarded: Promise<T>, ms: number, late: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      keepAlive(guarded); // the read goes on past the card's wait; after the response, after() keeps it alive (quality review 3)
      resolve(late);
    }, ms);
  });
  try {
    return await Promise.race([guarded, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** The bill's Congress.gov record through the record cache (a day), read again when it predates summaries. */
export async function readBill(d: ToolDeps, b: { congress: number; type: string; number: number }): Promise<BillResult> {
  const read = (age: number) => cached<CongressBill>(d.db, billCacheKey(b), () => d.sources.getBill(b), billRecord(d), age);
  let r = await read(MAX_AGE_HOURS);
  // A record cached before summaries or titles were kept is read again: the card shows the summary, and the count checks each
  // filing against every title (the CHIPS run, 2026-12-17).
  if (r.status === "ok" && (r.rows[0]?.summaries === undefined || r.rows[0]?.titles === undefined)) r = await read(0);
  if (r.status === "none") return { status: "none" };
  if (r.status !== "ok" || !r.rows[0]) return { status: "could_not_check" };
  return { status: "ok", bill: r.rows[0], fetchedAt: r.fetchedAt };
}

/**
 * The search's filings and the ones the app already holds that name the bill (lda.gov's word search misses some a client's or
 * firm's search found), once each, amendments applied. `alsoHeld`: how many the search itself did not return.
 */
async function withHeld(d: ToolDeps, nodeId: string, found: readonly LdaFiling[]): Promise<{ rows: FactRow[]; alsoHeld: number }> {
  const seen = new Set(found.map((f) => f.filing_uuid));
  const held = (await cachedFor(d.db, nodeId)).filter((r) => !seen.has((r.payload as LdaFiling).filing_uuid));
  const all = applyAmendments([...found, ...held.map((r) => r.payload as LdaFiling)]);
  return { rows: factRows(all.map(filingRecord(d))), alsoHeld: held.length };
}

async function countLobbying(d: ToolDeps, b: BillRef, bill: Promise<BillResult>): Promise<BillLobbying> {
  const got = await bill;
  // Without the bill's own record its introduction date is unknown, so no filing can be checked against it (review C1).
  // Congress.gov answered "no such bill" (a result, rule 5) or did not answer (a failure, fix 4b): never worded as each other (rules I2).
  if (got.status === "none") return { status: "not_counted", reason: "no_bill" };
  if (got.status !== "ok") return { status: "not_counted", reason: "bill_record" };
  const nodeId = `bill:${b.type}${b.number}-${b.congress}`;
  const { searched, result: r } = await billFilings([b], d, [got.bill]);
  if (r.status === "none") {
    const { rows, alsoHeld } = await withHeld(d, nodeId, []);
    return { status: "ok", rows, searched, ...(alsoHeld > 0 ? { alsoHeld } : {}) };
  }
  if (r.status === "could_not_check") {
    return r.reason === "rate_limited"
      ? { status: "not_counted", reason: "rate_limited", ...(r.retryAfterSec !== undefined ? { retryAfterSec: r.retryAfterSec } : {}) }
      : { status: "not_counted", reason: "could_not_check" };
  }
  // A list cut at the page cap is not charted (decision 027). One cut short because lda.gov was busy is counted from what was
  // read, and the card says how much was not (the CHIPS run, 2026-12-17).
  // A list read to the bill's ceiling of results is its newest part, counted and said so (fix 4d).
  if (r.truncated && r.truncated.reason === "page_cap") return { status: "not_counted", reason: "partial" };
  const { rows, alsoHeld } = await withHeld(d, nodeId, r.rows);
  // A busy list kept from an earlier read says when it was read (decision 036); one read just now says nothing more.
  // The read window is the posted days of the rows counted here, held ones included (fix 4a): never another list's.
  const window = r.truncated ? postedOf(rows) : null;
  const busy = r.truncated ? { ...busyOf(r.truncated), ...(window ? { posted: window } : {}), ...(r.kept ? { readAt: r.fetchedAt } : {}) } : null;
  return { status: "ok", rows, searched, ...(alsoHeld > 0 ? { alsoHeld } : {}), ...(busy ? { busy } : {}) };
}

const postedOf = (rows: readonly FactRow[]): { from: string; to: string } | null => {
  const days = rows.flatMap((r) => (r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? [r.date] : [])).sort();
  return days.length > 0 ? { from: days[0]!, to: days.at(-1)! } : null;
};

const busyOf = (t: Truncated): BusyRead => ({
  ...(t.reason === "ceiling" ? { ceiling: true as const } : {}),
  ...(t.read !== undefined && t.of !== undefined ? { read: t.read, of: t.of, searches: t.searches ?? 1 } : {}),
  ...(t.unanswered ? { unanswered: t.unanswered } : {}),
  ...(t.unchecked ? { unchecked: t.unchecked } : {}),
  ...(t.numbers ? { numbers: t.numbers } : {}),
  ...(t.title ? { title: t.title } : {}),
  ...(t.posted ? { posted: { ...t.posted } } : {}),
});

/** The two reads for a bill node, each with its own wait timed from the same start; null for a node that is not a bill. */
export function billStages(d: ToolDeps, o: { timeoutMs?: number; countMs?: number } = {}): BillStages {
  const ms = o.timeoutMs ?? TIMEOUT_MS;
  const countMs = o.countMs ?? ms;
  return (nodeId) => {
    const b: BillRef | null = nodeId.startsWith("bill:") ? parseBillId(nodeId.slice(5)) : null;
    if (!b) return null;
    // The count waits on the record only for the bill's short title.
    const bill = within<BillResult>(readBill(d, b), ms, { status: "could_not_check" }, { status: "could_not_check" }, "Congress.gov read");
    const uncapped = guard<BillLobbying>(countLobbying(d, b, bill), { status: "not_counted", reason: "could_not_check" }, "lobbying count");
    const lobbying = capped<BillLobbying>(uncapped, countMs, { status: "not_counted", reason: "late" });
    return { bill, lobbying, uncapped };
  };
}

/** Both reads at once, for a tapped bill's panel; null for a node that is not a bill. */
export function billLoader(d: ToolDeps, o: { timeoutMs?: number } = {}): BillLoader {
  const stages = billStages(d, o);
  return async (nodeId) => {
    const s = stages(nodeId);
    if (!s) return null;
    const [bill, lobbying] = await Promise.all([s.bill, s.lobbying]);
    return { bill, lobbying };
  };
}
