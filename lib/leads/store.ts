import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { checks, leads, personAnswers } from "@/lib/db/schema";
import type { NodeId, RecordRef } from "@/lib/domain";
import type { PatternId } from "@/lib/hunts";
import { checksFor, withPersonAnswer } from "@/lib/checks";
import { verdict } from "@/lib/checks/verdict";
import type { CheckContext, CheckOutcome, Lead, PersonAnswer } from "@/lib/checks/types";
import { PLAIN_NAMES } from "./headline";

const CHUNK = 500;
type LeadRow = typeof leads.$inferSelect;
type CheckRow = typeof checks.$inferSelect;
/** A check's stored outcome as one investigation sees it: the shared row, or that investigation's person answer over it. */
export type StepRow = Pick<CheckRow, "checkId" | "result" | "resultText" | "evidenceRefs">;

const outcomesOf = (rows: readonly StepRow[]): Map<string, CheckOutcome> =>
  new Map(rows.map((c) => [c.checkId, { state: c.result, resultText: c.resultText, evidenceRefs: c.evidenceRefs as RecordRef[] }]));

/**
 * The lead's check rows as `investigationId` sees them (final review, Important 3): the shared rows, with that investigation's
 * person answers in place of the person checks' needs_you. With no investigation, the shared rows alone: no one's answer.
 */
export async function stepRows(db: Db, leadId: string, investigationId?: string): Promise<readonly StepRow[]> {
  const shared = await db.select().from(checks).where(eq(checks.leadId, leadId));
  if (investigationId === undefined) return shared;
  const answers = await db.select().from(personAnswers).where(and(eq(personAnswers.leadId, leadId), eq(personAnswers.investigationId, investigationId)));
  const byCheck = new Map<string, StepRow>(answers.map((a) => [a.checkId, a]));
  return [...shared.filter((r) => !byCheck.has(r.checkId)), ...byCheck.values()];
}

/** droppedBy is not stored: it is recomputed from the stored check rows, so it cannot drift from them. */
function toLead(r: LeadRow, checkRows: readonly StepRow[]): Lead {
  const patternId = r.patternId as PatternId;
  if (!Object.hasOwn(PLAIN_NAMES, patternId)) throw new Error(`Lead ${r.id} has an unknown pattern ${r.patternId}`);
  const v = verdict(outcomesOf(checkRows), checksFor(patternId));
  return {
    id: r.id, patternId, plainName: PLAIN_NAMES[patternId], headline: r.headline, subjectNodeId: r.subjectNode as NodeId,
    evidenceRefs: r.evidenceRefs as RecordRef[], row: r.row, ...v,
  };
}

/** Status is never taken from the lead object: it is earned only through runCheck and verdict(), so a new row is always open.
 * Upsert on the deterministic id. Re-raising refreshes the lead's text and row but keeps the status its checks earned. */
export async function saveLeads(db: Db, items: readonly Lead[]): Promise<void> {
  const unique = [...new Map(items.map((l) => [l.id, l])).values()];
  for (let i = 0; i < unique.length; i += CHUNK) {
    await db
      .insert(leads)
      .values(unique.slice(i, i + CHUNK).map((l) => ({
        id: l.id, patternId: l.patternId, subjectNode: l.subjectNodeId, evidenceRefs: [...l.evidenceRefs], status: "open", headline: l.headline, row: { ...l.row },
      })))
      .onConflictDoUpdate({
        target: leads.id,
        set: {
          patternId: sql`excluded.pattern_id`, subjectNode: sql`excluded.subject_node`, evidenceRefs: sql`excluded.evidence_refs`,
          headline: sql`excluded.headline`, row: sql`excluded.row`,
        },
      });
  }
}

/** The lead as `investigationId` sees it: its status counts that investigation's person answers and no one else's. */
export async function getLead(db: Db, id: string, investigationId?: string): Promise<Lead | null> {
  const [r] = await db.select().from(leads).where(eq(leads.id, id));
  if (!r) return null;
  return toLead(r, await stepRows(db, id, investigationId));
}

/** Every lead, dropped ones included (rule 6), with no investigation's person answers. */
export async function listLeads(db: Db): Promise<readonly Lead[]> {
  const [ls, cs] = await Promise.all([db.select().from(leads), db.select().from(checks)]);
  return ls.map((l) => toLead(l, cs.filter((c) => c.leadId === l.id)));
}

/**
 * Run one check on a saved lead and store its result. personAnswer settles a person check, only in `investigationId`, and is
 * rejected for a code check. A person check's shared row is always what code shows (needs_you); a rerun with no answer keeps
 * the investigation's answer, so a dropped lead stays dropped (rule 6). The lead comes back as that investigation sees it.
 */
export async function runCheck(
  db: Db,
  ctx: CheckContext,
  leadId: string,
  checkId: string,
  personAnswer?: PersonAnswer,
  investigationId?: string,
): Promise<{ outcome: CheckOutcome; lead: Lead }> {
  const lead = await getLead(db, leadId);
  if (!lead) throw new Error(`No lead with id ${leadId}`);
  const def = checksFor(lead.patternId).find((c) => c.id === checkId);
  if (!def) throw new Error(`Lead ${leadId} has no check ${checkId}`);
  if (personAnswer !== undefined && def.settledBy !== "person") {
    throw new Error(`Check ${checkId} is settled by code; only a person check accepts a person's answer`);
  }
  if (personAnswer !== undefined && investigationId === undefined) throw new Error(`A person's answer on ${checkId} needs the investigation it belongs to`);
  const shown = await def.run(lead, ctx);
  const row = { leadId, checkId, result: shown.state, resultText: shown.resultText, evidenceRefs: [...shown.evidenceRefs], runAt: new Date() };
  await db.insert(checks).values(row).onConflictDoUpdate({ target: [checks.leadId, checks.checkId], set: row });
  if (personAnswer !== undefined && investigationId !== undefined) {
    const a = withPersonAnswer(shown, personAnswer);
    const answer = { investigationId, leadId, checkId, result: personAnswer, resultText: a.resultText, evidenceRefs: [...a.evidenceRefs], answeredAt: new Date() };
    await db.insert(personAnswers).values(answer).onConflictDoUpdate({ target: [personAnswers.investigationId, personAnswers.leadId, personAnswers.checkId], set: answer });
  }
  // leads.status is the shared view (no one's answers); every read recomputes the status it shows (toLead).
  const shared = verdict(outcomesOf(await stepRows(db, leadId)), checksFor(lead.patternId));
  await db.update(leads).set({ status: shared.status }).where(eq(leads.id, leadId));
  const rows = await stepRows(db, leadId, investigationId);
  const mine = rows.find((r) => r.checkId === checkId);
  const outcome: CheckOutcome = mine ? { state: mine.result, resultText: mine.resultText, evidenceRefs: mine.evidenceRefs as RecordRef[] } : shown;
  const v = verdict(outcomesOf(rows), checksFor(lead.patternId));
  return { outcome, lead: { ...lead, ...v, droppedBy: v.droppedBy } };
}
