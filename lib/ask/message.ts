// The one message the server sends the agent for a request. Its first line tells the agent which prompt and model to use;
// the agent reads it back with requestOf (agent/lib). Both sides import this file, so they cannot disagree.
import type { Person } from "@/lib/openui/persons-core";

export type AskKind = "first_answer" | "panel";
export type AgentRequest = { kind: AskKind; person: Person };

const HEADER = /^\[ss:kind=(first_answer|panel);person=(everyone|reporter|student|advocacy|company|broadcast)\]/;

export function buildMessage(r: AgentRequest & { question?: string; nodeId?: string; existingNodeIds?: readonly string[] }): string {
  return [
    `[ss:kind=${r.kind};person=${r.person}]`,
    ...(r.nodeId ? [`Selected node: ${r.nodeId}`] : []),
    `Question: ${(r.question ?? "").trim() || "Show what the records say about this node."}`,
    ...(r.existingNodeIds && r.existingNodeIds.length > 0 ? [`Already on the map (do not write these nodes again): ${r.existingNodeIds.join(", ")}`] : []),
    "Fetch the records you need with your tools first. Each search_lobbying call also runs the lead hunts over the filings it returns and gives you their leads. If you made more than one search_lobbying call, call run_hunts once over the filings of all of them together (up to 40), so patterns across the searches are found. Write no text until your last tool call is done.",
    "Then reply with OpenUI Lang only, as your instructions describe, and no other text.",
  ].join("\n");
}

/** What the first line of a message asks for, or null when it carries no header. */
export function requestOf(text: string): AgentRequest | null {
  const m = HEADER.exec(text.trimStart());
  return m ? { kind: m[1] as AskKind, person: m[2] as Person } : null;
}
