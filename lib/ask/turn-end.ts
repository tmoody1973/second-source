// The end of an ask turn (Task 12): the writes that must happen before the stream says `done` (the turn's cost settled, the map
// and its hunts saved), and a stopwatch that logs how long each step after the reply took, numbers only (no content, no keys).
import type { Db } from "@/lib/db/client";
import type { SpendMeter } from "@/lib/limits/meter";
import { leadIdsFor } from "../agent/lead-tools";
import { recordLeadHunts } from "../leads/hunts";
import { persistMap, type MapLinkRow, type MapNodeRow } from "./persist";

/** Each run_hunts call's filings (by call id) and the lead ids each raises, worked out once per call. */
export type Hunts = { hunted: Map<string, readonly string[]>; perCall: Map<string, ReadonlySet<string>> };

export type Stopwatch = { lap(label: string): void; line(): string };

/** Milliseconds between laps, as "label=ms" pairs: what the log line says, never what the turn said. */
export function stopwatch(now: () => number = () => performance.now()): Stopwatch {
  let last = now();
  let laps: readonly string[] = [];
  return {
    lap(label) {
      const t = now();
      laps = [...laps, `${label}=${Math.round(t - last)}`];
      last = t;
    },
    line: () => laps.join(" "),
  };
}

const errorClass = (e: unknown): string => (e instanceof Error ? e.constructor.name : typeof e);

/** The lead ids one run_hunts call raises, worked out once per call. */
async function callLeads(db: Db, h: Hunts, id: string, uuids: readonly string[]): Promise<ReadonlySet<string>> {
  const known = h.perCall.get(id);
  if (known !== undefined) return known;
  const ids = await leadIdsFor(db, uuids);
  h.perCall.set(id, ids);
  return ids;
}

/** The lead ids this request's run_hunts calls raise: the union of each call over its own filings (the hunts compare filings within a call). */
export async function suppliedLeads(db: Db, h: Hunts): Promise<ReadonlySet<string>> {
  const out = new Set<string>();
  for (const [id, uuids] of h.hunted) (await callLeads(db, h, id, uuids)).forEach((l) => out.add(l));
  return out;
}

/** Each run_hunts call that ran, kept with this investigation: the leads it raised and the filings it hunted over (finding 5). */
async function recordHunts(db: Db, investigationId: string, h: Hunts): Promise<void> {
  for (const [id, uuids] of h.hunted) await recordLeadHunts(db, investigationId, await callLeads(db, h, id, uuids), uuids);
}

export type TurnSave = { db: Db; meter: SpendMeter; settle: { refundable: boolean; aborted: boolean }; investigationId: string; nodes: readonly MapNodeRow[]; links: readonly MapLinkRow[]; hunts: Hunts; watch: Stopwatch };

/** Settles the turn's cost, then saves the map and its hunts. Each failure is logged by class and the next still runs. */
export async function saveTurn(s: TurnSave): Promise<void> {
  try {
    // Security review I1: a person who leaves, or a call the caps stopped, is never refunded: what ran was billed.
    await s.meter.settle(s.settle);
  } catch (e) {
    console.error(`ask: settling the turn's cost failed (${errorClass(e)})`);
  }
  s.watch.lap("settle");
  try {
    await persistMap(s.db, s.investigationId, s.nodes, s.links);
  } catch (e) {
    console.error(`ask: saving the map failed (${errorClass(e)})`); // the stream ends anyway; the next load shows what was saved
  }
  s.watch.lap("persist_map");
  try {
    await recordHunts(s.db, s.investigationId, s.hunts);
  } catch (e) {
    console.error(`ask: saving the hunts failed (${errorClass(e)})`); // its leads' checks then cannot be written from this investigation
  }
  s.watch.lap("record_hunts");
}
