import { eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { checks, leads } from "@/lib/db/schema";
import type { NodeId, RecordRef } from "@/lib/domain";
import type { PatternId } from "@/lib/hunts";
import { checksFor, withPersonAnswer } from "@/lib/checks";
import { verdict } from "@/lib/checks/verdict";
import type { CheckContext, CheckOutcome, Lead, PersonAnswer } from "@/lib/checks/types";
import { PLAIN_NAMES } from "./headline";

const CHUNK = 500;
type LeadRow = typeof leads.$inferSelect;
type CheckRow = typeof checks.$inferSelect;

const outcomesOf = (rows: readonly CheckRow[]): Map<string, CheckOutcome> =>
  new Map(rows.map((c) => [c.checkId, { state: c.result, resultText: c.resultText, evidenceRefs: c.evidenceRefs as RecordRef[] }]));

/** droppedBy is not stored: it is recomputed from the stored check rows, so it cannot drift from them. */
function toLead(r: LeadRow, checkRows: readonly CheckRow[]): Lead {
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

export async function getLead(db: Db, id: string): Promise<Lead | null> {
  const [r] = await db.select().from(leads).where(eq(leads.id, id));
  if (!r) return null;
  return toLead(r, await db.select().from(checks).where(eq(checks.leadId, id)));
}

/** Every lead, dropped ones included (rule 6). */
export async function listLeads(db: Db): Promise<readonly Lead[]> {
  const [ls, cs] = await Promise.all([db.select().from(leads), db.select().from(checks)]);
  return ls.map((l) => toLead(l, cs.filter((c) => c.leadId === l.id)));
}

/**
 * Run one check on a saved lead and store its result. personAnswer settles a person check and is
 * rejected for a code check; a person check with no answer comes back needs_you.
 */
export async function runCheck(
  db: Db,
  ctx: CheckContext,
  leadId: string,
  checkId: string,
  personAnswer?: PersonAnswer,
): Promise<{ outcome: CheckOutcome; lead: Lead }> {
  const lead = await getLead(db, leadId);
  if (!lead) throw new Error(`No lead with id ${leadId}`);
  const def = checksFor(lead.patternId).find((c) => c.id === checkId);
  if (!def) throw new Error(`Lead ${leadId} has no check ${checkId}`);
  if (personAnswer !== undefined && def.settledBy !== "person") {
    throw new Error(`Check ${checkId} is settled by code; only a person check accepts a person's answer`);
  }
  // Re-running a person check without an answer resets it to needs_you, on purpose: an answer is only kept when given again.
  const shown = await def.run(lead, ctx);
  const result = personAnswer !== undefined ? withPersonAnswer(shown, personAnswer) : shown;
  const row = { leadId, checkId, result: result.state, resultText: result.resultText, evidenceRefs: [...result.evidenceRefs], runAt: new Date() };
  await db.insert(checks).values(row).onConflictDoUpdate({ target: [checks.leadId, checks.checkId], set: row });
  const stored = await db.select().from(checks).where(eq(checks.leadId, leadId));
  const v = verdict(outcomesOf(stored), checksFor(lead.patternId));
  await db.update(leads).set({ status: v.status }).where(eq(leads.id, leadId));
  return { outcome: result, lead: { ...lead, ...v, droppedBy: v.droppedBy } };
}
