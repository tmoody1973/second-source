import type { SourceName } from "@/lib/sources/result";

export type LinkDropReason = "record_not_on_file" | "record_does_not_show_link" | "malformed" | "model_wrote_lead";

/** What /api/ask and /api/tap send to the browser, one JSON object per line. */
export type StreamEvent =
  | { type: "statements"; target: "map" | "panel"; text: string }
  | { type: "link_dropped"; from: string; to: string; recordRef: string; reason: LinkDropReason }
  // A map statement the server could not read in canonical form is dropped, never sent on.
  // A lead is raised only by the app's hunts, with its checks; one the model writes is dropped (rule 6).
  | { type: "statement_dropped"; name: string; reason: "malformed" | "model_wrote_lead" }
  | { type: "node_capped"; nodeId: string }
  | { type: "could_not_check"; source: SourceName; retryAfterSec?: number }
  | { type: "limit"; reason: "person_cap" | "overall_ceiling"; message: string }
  | { type: "repaired" }
  | { type: "done" }
  | { type: "error"; message: string };

export function encodeEvent(e: StreamEvent): string {
  return `${JSON.stringify(e)}\n`;
}

/** Splits `carry + chunk` into whole lines; the unfinished last line comes back as the new carry. */
export function decodeEvents(chunk: string, carry: string): { events: StreamEvent[]; carry: string } {
  const lines = `${carry}${chunk}`.split("\n");
  const rest = lines.pop() ?? "";
  const events = lines.filter((l) => l.trim() !== "").map((l) => JSON.parse(l) as StreamEvent);
  return { events, carry: rest };
}
