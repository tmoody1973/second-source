import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { edges, nearMatchDecisions, nodes } from "@/lib/db/schema";
import type { NodeId, RecordRef } from "@/lib/domain";
import { isRecordRef } from "@/lib/map/check-link";

export const NEAR_MATCH_DECISIONS = ["confirm", "reject", "open"] as const;
export type NearMatchDecision = (typeof NEAR_MATCH_DECISIONS)[number];

export type NearMatchInput = {
  investigationId: string;
  a: NodeId;
  b: NodeId;
  decision: NearMatchDecision;
  evidenceRefs: readonly RecordRef[];
  /** A bill map's similar-name line (decision 039): the answer is kept for this investigation's display only, so a confirm
   *  adds no app-wide same_as edge. */
  displayOnly?: boolean;
};

/** A confirmed or rejected pair given a different answer: the saved answer stands (Phase 1). */
export class AlreadyDecided extends Error {
  constructor(readonly decision: string) {
    super(`Already decided: ${decision}`);
  }
}

/**
 * Record a person's answer on a possible same-entity pair (rule 3, decision 016).
 * confirm adds ONE same_as edge (never a second) and never touches either node. reject and open add no edge.
 * An open pair may become confirm or reject; a confirmed or rejected pair is final in Phase 1.
 * The decision row and the edge are written in one transaction.
 * Edges are app-wide in Phase 1: a unique index allows one same_as edge per pair across all investigations, and a reject in
 * another investigation does not remove an edge someone else confirmed. Per-investigation views of that are Phase 2.
 */
export async function resolveNearMatch(db: Db, input: NearMatchInput): Promise<void> {
  const { investigationId, decision, evidenceRefs } = input;
  if (!(NEAR_MATCH_DECISIONS as readonly string[]).includes(decision)) throw new Error(`Unknown decision "${decision}": use confirm, reject or open`);
  if (input.a === input.b) throw new Error("A near match needs two different records");
  const bad = evidenceRefs.find((r) => !isRecordRef(r));
  if (bad !== undefined) throw new Error(`"${bad}" is not a record ref`);
  if (decision === "confirm" && evidenceRefs.length === 0) throw new Error("Confirming needs at least one filing behind it");
  const [a, b] = input.a < input.b ? [input.a, input.b] : [input.b, input.a]; // one row per pair, whichever order it arrives in

  await db.transaction(async (tx) => {
    const found = await tx.select({ id: nodes.id }).from(nodes).where(inArray(nodes.id, [a, b]));
    for (const id of [a, b]) if (!found.some((n) => n.id === id)) throw new Error(`No node with id ${id}`);

    // Make the row exist, then lock it: a second concurrent confirm waits here and then sees the first one's edge.
    const pair = { investigationId, nodeA: a, nodeB: b };
    await tx.insert(nearMatchDecisions).values({ ...pair, decision: "open", evidenceRefs: [] }).onConflictDoNothing();
    const [row] = await tx
      .select()
      .from(nearMatchDecisions)
      .where(and(eq(nearMatchDecisions.investigationId, investigationId), eq(nearMatchDecisions.nodeA, a), eq(nearMatchDecisions.nodeB, b)))
      .for("update");
    if (!row) throw new Error("Near-match decision row is missing");
    if (row.decision !== "open" && row.decision !== decision) throw new AlreadyDecided(row.decision);

    await tx
      .update(nearMatchDecisions)
      .set({ decision, evidenceRefs: [...evidenceRefs], decidedAt: new Date() })
      .where(eq(nearMatchDecisions.id, row.id));

    if (decision === "confirm" && input.displayOnly !== true) {
      const [existing] = await tx
        .select({ id: edges.id })
        .from(edges)
        .where(and(eq(edges.relationship, "same_as"), eq(edges.source, a), eq(edges.target, b)));
      if (!existing) {
        await tx.insert(edges).values({ source: a, target: b, relationship: "same_as", tier: "corroborated", sourceIds: [...evidenceRefs] }).onConflictDoNothing();
      }
    }
  });
}
