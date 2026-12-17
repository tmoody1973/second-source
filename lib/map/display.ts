// What the map draws, decided in plain functions so the solid/dashed rule has one home.
import type { Tier } from "@/lib/domain";

export type NodeView = { id: string; kind: string; label: string; sublabel?: string; tier: Tier; state?: "normal" | "selected" | "dropped" };
export type LinkView = {
  from: string;
  to: string;
  relationship: string;
  recordRef: string;
  tier: Tier;
  amountUsd?: number;
  amountLabel?: string;
  date?: string;
  // Copied by the server from the solid link's own filing (lib/map/schema.ts, mapLinkViewProps); absent on any other link.
  filedUsd?: number;
  filedKind?: "income" | "expenses";
  filedPeriod?: string;
  filedFirm?: number;
  filedClient?: number;
  filedDate?: string;
  onBehalfOf?: boolean;
  selfFiled?: boolean; filedType?: string;
};

/** A line is solid only when one filed record backs it (rule 1). Every other tier is dashed. */
export const isSolid = (tier: Tier): boolean => tier === "ground_truth";

/**
 * The stream stamps every model-written node "tentative" (Task 11), so a node is drawn solid when it is
 * ground_truth itself or when a ground_truth link touches it.
 */
export function displayTier(node: Pick<NodeView, "id" | "tier">, links: readonly Pick<LinkView, "from" | "to" | "tier">[]): Tier {
  if (node.tier === "ground_truth") return "ground_truth";
  return links.some((l) => l.tier === "ground_truth" && (l.from === node.id || l.to === node.id)) ? "ground_truth" : node.tier;
}
