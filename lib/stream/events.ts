import type { SourceName } from "@/lib/sources/result";

/** What /api/ask and /api/tap send to the browser, one JSON object per line. */
export type StreamEvent =
  | { type: "statements"; target: "map" | "panel"; text: string }
  | { type: "link_dropped"; from: string; to: string; recordRef: string; reason: "record_not_on_file" | "record_does_not_show_link" | "malformed" }
  // A map statement the server could not read in canonical form is dropped, never sent on.
  | { type: "statement_dropped"; name: string; reason: "malformed" }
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
