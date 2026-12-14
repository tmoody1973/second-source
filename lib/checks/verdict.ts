import type { CheckDef, CheckOutcome, Lead } from "./types";

/**
 * The only place a lead gets a status. Any rules_it_out drops the lead, with the first such check
 * in definition order as the reason; every check answered and none ruling it out holds; anything
 * else, including needs_you and could_not_check, leaves it open. The model never calls this.
 */
export function verdict(
  outcomes: ReadonlyMap<string, CheckOutcome>,
  defs: readonly CheckDef[],
): Pick<Lead, "status" | "droppedBy"> {
  for (const d of defs) {
    const o = outcomes.get(d.id);
    if (o?.state === "rules_it_out") {
      return { status: "dropped", droppedBy: { checkId: d.id, resultText: o.resultText, evidenceRefs: o.evidenceRefs } };
    }
  }
  const allAnswered = defs.length > 0 && defs.every((d) => outcomes.get(d.id)?.state === "does_not_rule_it_out");
  return { status: allAnswered ? "holds" : "open" };
}
