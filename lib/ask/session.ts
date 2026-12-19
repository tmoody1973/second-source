// What the route needs from the agent: the reply's text as it arrives. The real one talks to the eve agent (eve-session.ts);
import type { BillRef } from "@/lib/sources/lda";
// tests pass a fake. A reply that ends abnormally throws a cut-off error after every received chunk was yielded.
import { GatewayCutOffError } from "@/lib/model/gateway";
import type { NodeRecords } from "@/lib/map/tap-context";
import type { Activity, PanelRows } from "@/lib/stream/events";
import type { HuntsListener } from "./eve-events";
import type { AgentRequest } from "./message";
import type { BillScope } from "./bill-scope";

export type CutOffReason = "no_done" | "length" | "aborted";

export class ReplyCutOff extends Error {
  readonly code = "reply_cut_off";
  constructor(readonly reason: CutOffReason) {
    super(`The reply was cut off (${reason})`);
    this.name = "ReplyCutOff";
  }
}

export type SessionRequest = AgentRequest & {
  question?: string;
  nodeId?: string;
  existingNodeIds: readonly string[];
  /** A bill question's Congress (lib/ask/bill-scope.ts), worked out from the question: the agent's message says it. */
  billScope?: BillScope | null;
  /** Aborted when the browser leaves; the real session cancels the agent's turn. */
  signal: AbortSignal;
  /** Called with the filings of each run_hunts call the agent makes: the leads those hunts raise are the ones this request may show. */
  onHunts: HuntsListener;
  /** A panel's node filings, gathered (and found) before the charge; the panel session writes from these (decision 020). */
  records?: NodeRecords;
  /** Called with a tap panel's server-written figure statements by name, before they are yielded (decision 021). */
  onFigures?: (byName: ReadonlyMap<string, string>) => void;
  /** Called with the rows those figures were counted from, so the browser's dials can count them again (Task 23). */
  onRows?: (rows: PanelRows) => void;
  /** Called with each tool call and model step as it starts and ends: the working view's only source (Task 29). */
  onActivity?: (a: Activity) => void;
  /** Called with each bill the agent asks get_bill for: the bill the map puts first (Task 24b, rule 2). */
  onBill?: (b: BillRef) => void;
  /** Called with the Gateway's cost, in dollars, of each model answer the agent's turn received (security review I2). */
  onUsage?: (costUsd: number) => void;
};
export type SessionFn = (req: SessionRequest) => AsyncIterable<string>;

/** The reason when this error is a reply that ended abnormally (ours, or the gateway's); null for any other failure. */
export function cutOffReason(e: unknown): CutOffReason | null {
  if (e instanceof ReplyCutOff || e instanceof GatewayCutOffError) return e.reason;
  return null;
}
