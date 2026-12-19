// Saves the checked map (ruling 12): only what checkStream let through, as nodes and investigation_nodes rows. Idempotent: running it
// again with the same map changes nothing, and a node that is already solid never goes back to dashed.
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { investigationNodes, investigations, nodes } from "@/lib/db/schema";
import type { NodeKind, Tier } from "@/lib/domain";
import { displayTier } from "@/lib/map/display";

export type MapNodeRow = { id: string; kind: NodeKind; label: string; tier: Tier };
export type MapLinkRow = { from: string; to: string; tier: Tier; recordRef?: string };

export async function createInvestigation(db: Db, owner: string, v: { title: string; startQuestion: string; personSetting: string }): Promise<string> {
  const [row] = await db.insert(investigations).values({ owner, ...v }).returning({ id: investigations.id });
  if (!row) throw new Error("The investigation was not saved");
  return row.id;
}

/** The node ids already on this investigation's map, or null when it is not this owner's (or does not exist). */
export async function existingNodes(db: Db, owner: string, investigationId: string): Promise<readonly string[] | null> {
  const [inv] = await db.select({ id: investigations.id }).from(investigations).where(and(eq(investigations.id, investigationId), eq(investigations.owner, owner)));
  if (!inv) return null;
  const rows = await db.select({ id: investigationNodes.nodeId }).from(investigationNodes).where(eq(investigationNodes.investigationId, investigationId));
  return rows.map((r) => r.id);
}

export async function persistMap(db: Db, investigationId: string, ns: readonly MapNodeRow[], links: readonly MapLinkRow[]): Promise<void> {
  if (ns.length > 0) {
    // The name stays as first saved: a label is model-written and unchecked, so it never renames a node other investigations share.
    // The tier only goes up (ground_truth stays).
    await db
      .insert(nodes)
      .values(ns.map((n) => ({ id: n.id, schema: n.kind, name: n.label, tier: displayTier(n, links) })))
      .onConflictDoUpdate({
        target: nodes.id,
        set: { tier: sql`case when ${nodes.tier} = 'ground_truth' then ${nodes.tier} else excluded.tier end` },
      });
    await db.insert(investigationNodes).values(ns.map((n) => ({ investigationId, nodeId: n.id }))).onConflictDoNothing();
  }
  await db.update(investigations).set({ updatedAt: new Date() }).where(eq(investigations.id, investigationId));
}

/** The question an investigation was started with; null when there is no such investigation. Ownership is the caller's check. */
export async function startQuestionOf(db: Db, investigationId: string): Promise<string | null> {
  const [row] = await db.select({ q: investigations.startQuestion }).from(investigations).where(eq(investigations.id, investigationId));
  return row?.q ?? null;
}
