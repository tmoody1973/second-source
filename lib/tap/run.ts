// The tap pipeline (decision 017): the server's own saved map and the tapped node's records go to the model; the browser sees only
// map statements the record check let through. Map only: a panel-shaped statement is dropped. A cut-off reply is not repaired.
import { recordBacking } from "@/lib/map/backing";
import type { Db } from "@/lib/db/client";
import { mapRowOf } from "@/lib/ask/map-rows";
import { persistMap, type MapLinkRow, type MapNodeRow } from "@/lib/ask/persist";
import { cutOffReason } from "@/lib/ask/session";
import type { ToolSources } from "@/lib/agent/tools";
import { charge, easternDay, type Who } from "@/lib/limits/spend";
import { spendMeter } from "@/lib/limits/meter";
import { checkStream } from "@/lib/map/check-stream";
import { statementName } from "@/lib/map/statements";
import { savedMap, tapContext, type TapContext } from "@/lib/map/tap-context";
import type { ChatMessage } from "@/lib/model/gateway";
import { ModelPaused } from "@/lib/model/paused";
import { TAP_MAX_NEW_NODES } from "@/lib/openui/caps";
import { promptFor } from "@/lib/openui/prompts";
import { getRecords } from "@/lib/records/cache";
import type { StreamEvent } from "@/lib/stream/events";
import type { TapBody } from "./body";
import { withContentKey } from "./keys";

/** `onUsage`: the cost AI Gateway reports for the call, so the tap is charged it (security review I1). */
export type TapChat = (req: { messages: readonly ChatMessage[]; signal: AbortSignal; onUsage?: (costUsd: number) => void }) => AsyncIterable<string>;
export type TapRunDeps = { db: Db; who: Who; chat: TapChat; sources?: ToolSources; signal: AbortSignal };
export type TapStart =
  | { status: "not_found" }
  | { status: "bad_node" }
  | { status: "ok"; events: AsyncGenerator<StreamEvent> };

type Clock = { t0: number; firstStatementsMs: number | null };
const done = (c: Clock): StreamEvent => ({ type: "done", timings: { firstStatementsMs: c.firstStatementsMs, totalMs: Math.round(performance.now() - c.t0) } });
const errorClass = (e: unknown): string => (e instanceof Error ? e.constructor.name : typeof e);

async function* single(...events: StreamEvent[]): AsyncGenerator<StreamEvent> {
  yield* events;
}

export async function tap(body: TapBody, deps: TapRunDeps): Promise<TapStart> {
  const clock: Clock = { t0: performance.now(), firstStatementsMs: null };
  // Ownership, the node and the node's records are settled before anything is charged: a tap that cannot call the model costs nothing.
  const saved = await savedMap(deps.db, `${deps.who.kind}:${deps.who.id}`, body.investigationId);
  if (saved === null) return { status: "not_found" };
  if (!saved.nodeIds.includes(body.nodeId)) return { status: "bad_node" };
  let ctx: TapContext;
  try {
    ctx = await tapContext(deps.db, body.nodeId, saved.program, { sources: deps.sources });
  } catch (e) {
    console.error(`tap: reading the records failed (${errorClass(e)})`);
    return { status: "ok", events: single({ type: "error", message: "The tap could not be completed. Try again." }, done(clock)) };
  }
  if (ctx.status === "could_not_check") {
    return { status: "ok", events: single({ type: "could_not_check", source: ctx.source, ...(ctx.retryAfterSec !== undefined ? { retryAfterSec: ctx.retryAfterSec } : {}) }, done(clock)) };
  }
  if (ctx.status === "none") return { status: "ok", events: single({ type: "no_records", source: ctx.source }, done(clock)) };
  const day = easternDay(); // a refund goes back to the day charged
  const paid = await charge(deps.db, deps.who, "tap_map", day);
  if (!paid.ok) return { status: "ok", events: single({ type: "limit", reason: paid.reason, message: paid.message }, done(clock)) };
  return { status: "ok", events: stream(body, deps, saved, ctx, clock, day) };
}

async function* stream(body: TapBody, deps: TapRunDeps, saved: { program: string; nodeIds: readonly string[] }, ctx: TapContext, clock: Clock, day: string): AsyncGenerator<StreamEvent> {
  const nodes = new Map<string, MapNodeRow>();
  const links: MapLinkRow[] = [];
  let answered = false; // the model sent its first word; a call refused or failed before it is refunded (Job D)
  let failed = false;
  const meter = spendMeter(deps.db, deps.who, "tap_map", day);
  const signal = AbortSignal.any([deps.signal, meter.signal]); // the person left, or a cap would be crossed
  try {
    const messages: ChatMessage[] = [{ role: "system", content: promptFor("tap_map", body.person) }, ...ctx.messages];
    let cutOff: ReturnType<typeof cutOffReason> = null;
    async function* tee(): AsyncGenerator<string> {
      try {
        for await (const chunk of deps.chat({ messages, signal, onUsage: (usd) => meter.onUsage(usd) })) {
          if (chunk.trim() !== "") answered = true;
          yield chunk;
        }
      } catch (e) {
        cutOff = signal.aborted ? "aborted" : cutOffReason(e);
        if (cutOff === null) throw e;
      }
    }
    const lookup = (refs: Parameters<typeof getRecords>[1]) => getRecords(deps.db, refs);
    for await (const e of checkStream(tee(), { lookup, backing: recordBacking(deps.db), maxNewNodes: TAP_MAX_NEW_NODES, existingNodeIds: new Set(saved.nodeIds) })) {
      if (e.type === "statements" && e.target === "panel") {
        yield { type: "statement_dropped", name: statementName(e.text), reason: "panel_on_tap" }; // a tap draws boxes only
        continue;
      }
      const { node, link } = mapRowOf(e);
      if (node) nodes.set(node.id, node);
      if (link) links.push(link);
      if (e.type === "statements" && clock.firstStatementsMs === null) clock.firstStatementsMs = Math.round(performance.now() - clock.t0);
      yield withContentKey(e);
    }
    if (cutOff) yield { type: "reply_cut_off", reason: cutOff };
    if (cutOff && !answered) failed = true;
  } catch (e) {
    if (!answered) failed = true;
    // The cause is not sent on: it could name a path or carry a header. The log line has the class only.
    console.error(`tap: stream failed (${errorClass(e)})`);
    yield e instanceof ModelPaused ? { type: "model_paused" } : { type: "error", message: "The tap could not be completed. Try again." };
  } finally {
    try {
      // Security review I1: a person who leaves is never refunded; only a refusal or a failure before the first word is.
      const left = deps.signal.aborted || meter.signal.aborted;
      await meter.settle({ refundable: failed && !left, aborted: left });
    } catch (e) {
      console.error(`tap: settling the call failed (${errorClass(e)})`);
    }
    try {
      await persistMap(deps.db, body.investigationId, [...nodes.values()], links);
    } catch (e) {
      console.error(`tap: saving the map failed (${errorClass(e)})`);
    }
  }
  yield done(clock);
}
