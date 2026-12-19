// Turns an eve delivery stream into the reply's text, in order. Reasoning and tool-input deltas are skipped (a part's kind is on its
// first delta). Text the model wrote before a tool call (narration) cannot be told from the reply until it is complete, so it streams
// too; the prompt tells the model to write no text before its last tool call. A stream that ends any other way than a completed turn
// throws ReplyCutOff after every received chunk was yielded, so checked statements stay (ruling 2).
import type { Activity } from "../stream/events";
import { activityTracker } from "./activity";
import { ReplyCutOff } from "./session";
import { ModelPaused, refusesLive } from "../model/paused";
import { BILL_TYPES, type BillRef } from "../sources/lda";

type Ev = { readonly type: string; readonly data?: unknown };

/** Called with a run_hunts call's id and its filings; again with null if that call then settled badly (take it back). */
export type HuntsListener = (callId: string, filingUuids: readonly string[] | null) => void;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FILINGS = 40; // run_hunts' own input limit (agent/tools/run_hunts.ts), and what a search hunts over (MAX_HUNTED)
const huntable = (uuids: unknown): uuids is string[] =>
  Array.isArray(uuids) && uuids.length > 0 && uuids.length <= MAX_FILINGS && uuids.every((u) => typeof u === "string" && UUID.test(u));

const BILL_TYPE_SET: ReadonlySet<string> = new Set(BILL_TYPES);
/** get_bill's input as a BillRef, or null when any part has a shape the tool's schema does not allow. */
function billInput(input: unknown): BillRef | null {
  const i = (input ?? {}) as { congress?: unknown; type?: unknown; number?: unknown };
  const type = typeof i.type === "string" ? i.type.toLowerCase() : "";
  return Number.isInteger(i.congress) && Number.isInteger(i.number) && BILL_TYPE_SET.has(type) ? { congress: i.congress as number, type: type as BillRef["type"], number: i.number as number } : null;
}

/** The filings a search_lobbying call hunted over (lib/agent/lead-tools.ts searchAndHunt), or null when its hunts did not run. */
function searchHunted(output: unknown): string[] | null {
  const h = (output as { hunts?: { status?: unknown; filingUuids?: unknown } } | null | undefined)?.hunts;
  return h?.status === "ok" && huntable(h.filingUuids) ? h.filingUuids : null;
}

/** eve's `error: { code, message, hint? }` on a failed run, turn or session: true when it says the gateway refused the call. */
function refusedBy(error: unknown): boolean {
  const x = (error ?? null) as { message?: unknown; hint?: unknown } | null;
  return x !== null && [x.message, x.hint].some((t) => typeof t === "string" && refusesLive(t));
}

/** `onHunts` hears the filings of every run_hunts call that really ran, and of every search whose hunts ran, so the route knows which leads this request's agent raised. */
/** `onActivity` hears each tool call and model step as it starts and ends (the working view, Task 29). */
/** `onBill` hears each bill get_bill is asked for, when its input has the shape the tool's schema allows. */
/** `onUsage` hears the cost AI Gateway reported for each model answer, from eve's usage.recorded facts. */
export async function* replyText(events: AsyncIterable<Ev>, onHunts?: HuntsListener, onActivity?: (a: Activity) => void, onBill?: (b: BillRef) => void, onUsage?: (costUsd: number) => void): AsyncGenerator<string> {
  const track = activityTracker();
  const kinds = new Map<string, string>();
  const tools = new Map<string, string>(); // call id to tool name
  let last: string | null = null; // the text part that wrote last; a new one starts on its own line
  let length = false;
  let outcome: string | null = null;
  let paused = false; // a failed model run, turn or session whose error says the gateway refused it (credit or key)
  for await (const e of events) {
    const d = (e.data ?? {}) as Record<string, unknown>;
    if ((e.type === "model.settled" || e.type === "turn.settled" || e.type === "session.ended") && refusedBy(d.error)) paused = true;
    if (onActivity) for (const a of track(e)) onActivity(a);
    if (e.type === "usage.recorded") {
      const cost = (d.usage as { costUsd?: unknown } | undefined)?.costUsd;
      if (typeof cost === "number" && Number.isFinite(cost) && cost >= 0) onUsage?.(cost);
    }
    if (e.type === "content.delta") {
      const part = String(d.partId ?? "");
      if (typeof d.kind === "string") kinds.set(part, d.kind);
      if (kinds.get(part) === "text" && typeof d.delta === "string") {
        yield last !== null && last !== part ? `\n${d.delta}` : d.delta;
        last = part;
      }
    } else if (e.type === "call.requested") {
      const name = (d.capability as { name?: unknown } | undefined)?.name;
      const uuids = (d.input as { filing_uuids?: unknown } | undefined)?.filing_uuids;
      if (typeof name === "string") tools.set(String(d.callId), name);
      if (name === "run_hunts" && huntable(uuids) && d.inputError === undefined) onHunts?.(String(d.callId), uuids);
      const bill = name === "get_bill" && d.inputError === undefined ? billInput(d.input) : null;
      if (bill) onBill?.(bill);
    } else if (e.type === "call.settled") {
      const hunted = d.outcome === "completed" && tools.get(String(d.callId)) === "search_lobbying" ? searchHunted(d.output) : null;
      if (hunted) onHunts?.(String(d.callId), hunted);
      else if (d.outcome !== "completed") onHunts?.(String(d.callId), null);
    } else if (e.type === "model.settled" && d.finishReason === "length") length = true;
    else if (e.type === "turn.paused") throw new ReplyCutOff("length"); // the session's usage cap (agent/agent.ts): nobody answers its prompt
    else if (e.type === "turn.settled") outcome = String(d.outcome ?? "failed");
  }
  if (paused) throw new ModelPaused();
  if (length) throw new ReplyCutOff("length");
  if (outcome === null) throw new ReplyCutOff("no_done");
  if (outcome !== "completed") throw new ReplyCutOff("aborted");
}
