// A saved lead as the screen shows it: the lead, and every check that could rule it out in order, with the answer stored so far.
// The server builds this from the database, never from what the model wrote (rule 6).
import type { Db } from "@/lib/db/client";
import { checksFor } from "@/lib/checks";
import type { CheckState, Lead } from "@/lib/checks/types";
import type { CheckContext } from "@/lib/checks/types";
import { getLead, runCheck, stepRows } from "./store";

export type LeadStep = {
  id: string;
  question: string;
  state: CheckState;
  settledBy: "code" | "person";
  resultText?: string;
  evidenceRefs?: readonly string[];
};
export type LeadWithSteps = { lead: Lead; steps: readonly LeadStep[] };

/** Null when no such lead was ever raised by the app's hunts. `investigationId`: whose person answers count (store.ts stepRows). */
export async function leadWithSteps(db: Db, id: string, investigationId?: string): Promise<LeadWithSteps | null> {
  const lead = await getLead(db, id, investigationId);
  if (!lead) return null;
  const rows = await stepRows(db, id, investigationId);
  const steps = checksFor(lead.patternId).map((def): LeadStep => {
    const r = rows.find((x) => x.checkId === def.id);
    return {
      id: def.id,
      question: def.question,
      state: r?.result ?? "not_run",
      settledBy: def.settledBy,
      ...(r && r.resultText !== "" ? { resultText: r.resultText } : {}),
      ...(r && r.evidenceRefs.length > 0 ? { evidenceRefs: r.evidenceRefs } : {}),
    };
  });
  return { lead, steps };
}

/**
 * Runs every check of a lead once. Code checks settle; a person check with no answer comes back needs_you, so every
 * lead reaches the model already opening with what could rule it out.
 */
export async function runLeadChecks(db: Db, ctx: CheckContext, lead: Lead): Promise<LeadWithSteps> {
  for (const def of checksFor(lead.patternId)) await runCheck(db, ctx, lead.id, def.id);
  const done = await leadWithSteps(db, lead.id);
  if (!done) throw new Error(`Lead ${lead.id} vanished after its checks ran`);
  return done;
}
