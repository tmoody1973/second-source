// Which filings raised a lead, per investigation (lead_hunts; Task 19 review, finding 5). Written by the ask route for each
// run_hunts call that ran; read by run_check for its context (the first raise) and its ownership test.
import { and, asc, eq, exists, inArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { investigations, leadHunts, leads } from "@/lib/db/schema";
import type { CheckContext } from "@/lib/checks/types";
import { flatten } from "@/lib/hunts/parse";
import { getRecords, refFor } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";

/** One row per lead on file, for this investigation and these filings. A row already there is kept: the first raise wins. */
export async function recordLeadHunts(db: Db, investigationId: string, leadIds: Iterable<string>, filingUuids: readonly string[]): Promise<void> {
  const wanted = [...new Set(leadIds)];
  if (wanted.length === 0) return;
  const onFile = await db.select({ id: leads.id }).from(leads).where(inArray(leads.id, wanted));
  if (onFile.length === 0) return;
  await db
    .insert(leadHunts)
    .values(onFile.map(({ id }) => ({ leadId: id, investigationId, filingUuids: [...filingUuids] })))
    .onConflictDoNothing();
}

/** The filings of the earliest raise of this lead, in any investigation; null if none was recorded (a lead raised before lead_hunts). */
export async function firstHuntFilings(db: Db, leadId: string): Promise<string[] | null> {
  const [row] = await db
    .select({ filingUuids: leadHunts.filingUuids })
    .from(leadHunts)
    .where(eq(leadHunts.leadId, leadId))
    .orderBy(asc(leadHunts.raisedAt), asc(leadHunts.investigationId)) // same instant: a fixed, if arbitrary, order
    .limit(1);
  return row ? row.filingUuids : null;
}

/** What a check on this lead reads: the cached filings of its first raise, so the outcome is the same whoever runs it. */
export async function firstHuntContext(db: Db, leadId: string): Promise<CheckContext | null> {
  const uuids = await firstHuntFilings(db, leadId);
  if (uuids === null) return null;
  const have = await getRecords(db, uuids.map((u) => refFor("lda", u)));
  const t = flatten([...have.values()].map((r) => r.payload as LdaFiling));
  return { filings: t.filings, activities: t.activities };
}

/** Whether `owner` owns this investigation and a hunt in it raised this lead: the only way to write the lead's checks. */
export async function ownsLeadHunt(db: Db, owner: string, investigationId: string, leadId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: investigations.id })
    .from(investigations)
    .where(
      and(
        eq(investigations.id, investigationId),
        eq(investigations.owner, owner),
        exists(db.select({ one: leadHunts.leadId }).from(leadHunts).where(and(eq(leadHunts.investigationId, investigations.id), eq(leadHunts.leadId, leadId)))),
      ),
    )
    .limit(1);
  return row !== undefined;
}
