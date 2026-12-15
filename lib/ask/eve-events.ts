// Turns an eve delivery stream into the reply's text, in order. Reasoning and tool-input deltas are skipped (a part's kind is on its
// first delta). Text the model wrote before a tool call (narration) cannot be told from the reply until it is complete, so it streams
// too; the prompt tells the model to write no text before its last tool call. A stream that ends any other way than a completed turn
// throws ReplyCutOff after every received chunk was yielded, so checked statements stay (ruling 2).
import { ReplyCutOff } from "./session";

type Ev = { readonly type: string; readonly data?: unknown };

/** `onHunts` hears the filings every run_hunts call was asked about, so the route can tell which leads this request's agent raised. */
export async function* replyText(events: AsyncIterable<Ev>, onHunts?: (filingUuids: readonly string[]) => void): AsyncGenerator<string> {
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
      if (name === "run_hunts" && Array.isArray(uuids)) onHunts?.(uuids.filter((u): u is string => typeof u === "string"));
    } else if (e.type === "model.settled" && d.finishReason === "length") length = true;
    else if (e.type === "turn.settled") outcome = String(d.outcome ?? "failed");
  }
  if (length) throw new ReplyCutOff("length");
  if (outcome === null) throw new ReplyCutOff("no_done");
  if (outcome !== "completed") throw new ReplyCutOff("aborted");
}
