// Turns an eve delivery stream into the reply's text, in order. Reasoning and tool-input deltas are skipped (a part's kind is on its
// first delta). Text the model wrote before a tool call (narration) cannot be told from the reply until it is complete, so it streams
// too; the prompt tells the model to write no text before its last tool call. A stream that ends any other way than a completed turn
// throws ReplyCutOff after every received chunk was yielded, so checked statements stay (ruling 2).
import { ReplyCutOff } from "./session";

type Ev = { readonly type: string; readonly data?: unknown };

/** Called with a run_hunts call's id and its filings; again with null if that call then settled badly (take it back). */
export type HuntsListener = (callId: string, filingUuids: readonly string[] | null) => void;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FILINGS = 40; // run_hunts' own input limit (agent/tools/run_hunts.ts)

/** `onHunts` hears the filings of every run_hunts call that really ran, so the route knows which leads this request's agent raised. */
export async function* replyText(events: AsyncIterable<Ev>, onHunts?: HuntsListener): AsyncGenerator<string> {
  const kinds = new Map<string, string>();
  let last: string | null = null; // the text part that wrote last; a new one starts on its own line
  let length = false;
  let outcome: string | null = null;
  for await (const e of events) {
    const d = (e.data ?? {}) as Record<string, unknown>;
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
      const ok = Array.isArray(uuids) && uuids.length > 0 && uuids.length <= MAX_FILINGS && uuids.every((u) => typeof u === "string" && UUID.test(u));
      if (name === "run_hunts" && ok && d.inputError === undefined) onHunts?.(String(d.callId), uuids as string[]);
    } else if (e.type === "call.settled") {
      if (d.outcome !== "completed") onHunts?.(String(d.callId), null);
    } else if (e.type === "model.settled" && d.finishReason === "length") length = true;
    else if (e.type === "turn.settled") outcome = String(d.outcome ?? "failed");
  }
  if (length) throw new ReplyCutOff("length");
  if (outcome === null) throw new ReplyCutOff("no_done");
  if (outcome !== "completed") throw new ReplyCutOff("aborted");
}
