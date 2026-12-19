// The one message the server sends the agent for a request. Its first line tells the agent which prompt and model to use;
// the agent reads it back with requestOf (agent/lib). Both sides import this file, so they cannot disagree.
import type { Person } from "@/lib/openui/persons-core";
import type { BillScope } from "./bill-scope";

export type AskKind = "first_answer" | "panel";
export type AgentRequest = { kind: AskKind; person: Person };

const HEADER = /^\[ss:kind=(first_answer|panel);person=(everyone|reporter|student|advocacy|company|broadcast)\]/;

/** The bill line (lib/ask/bill-scope.ts): which Congress the question's bill numbers mean, how to search them, which boxes to draw. */
function billLine(s: BillScope): string {
  const [first, second] = s.years;
  const why = s.named ? "the one the question names" : "the current one, because the question names no year or Congress";
  return (
    `Bill numbers start over every Congress. This question means ${s.labels.join(" and ")} of the ${s.congress}${suffix(s.congress)} Congress (${first} and ${second}), ${why}. ` +
    `Search with filing_specific_lobbying_issues "${s.labels.join(" / ")}" and filing_year ${first}, call get_bill with congress ${s.congress}, and draw only ${s.ids.join(" and ")} as bill boxes, never another bill the filings name.`
  );
}
// ponytail: lib/sources/lda.ts has ordinal(); the agent bundles this file, so it imports nothing that runs.
const suffix = (n: number): string => (n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th"));

export function buildMessage(r: AgentRequest & { question?: string; nodeId?: string; existingNodeIds?: readonly string[]; billScope?: BillScope | null }): string {
  return [
    `[ss:kind=${r.kind};person=${r.person}]`,
    ...(r.nodeId ? [`Selected node: ${r.nodeId}`] : []),
    `Question: ${(r.question ?? "").trim() || "Show what the records say about this node."}`,
    ...(r.billScope ? [billLine(r.billScope)] : []),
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
