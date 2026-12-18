// What the map draws, decided in plain functions so the solid/dashed rule has one home.
import type { Tier } from "@/lib/domain";

export type NodeView = {
  id: string; kind: string; label: string; sublabel?: string; tier: Tier; state?: "normal" | "selected" | "dropped";
  /** A bill map's ranked client record (lib/map/schema.ts mapNodeViewProps): written by the server, never the model. */
  rank?: number; familyForms?: number; familyRecords?: number; notDrawn?: number;
};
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
  selfFiled?: boolean; filedType?: string; filedFirmName?: string; filedClientName?: string; filedPosted?: string;
};

/** A line is solid only when one filed record backs it (rule 1). Every other tier is dashed. */
export const isSolid = (tier: Tier): boolean => tier === "ground_truth";

/** A line's stroke width from the dollars its own filing reports (filedUsd, stamped by the server, never model text), in four
 * steps. No amount, or under $50,000, is the base width. */
export const lineWeight = (filedUsd: number | undefined): number =>
  filedUsd === undefined || filedUsd < 50_000 ? 2 : filedUsd < 250_000 ? 3.5 : filedUsd < 1_000_000 ? 5 : 6.5;

/** A drawn line's width: only a solid firm-to-client (hired) line carries dollars. A thick line to a bill would read as money
 * spent on that bill, and one to a lobbyist as a person's money, so those stay at the base width. */
export const linkWidth = (l: Pick<LinkView, "tier" | "relationship" | "filedUsd">): number =>
  isSolid(l.tier) && l.relationship === "hired" ? lineWeight(l.filedUsd) : 2;

// Dollar text: a $ sign, "USD" or "dollars". Bare digits are not dollars ("3M COMPANY", "Listed on 2 filings").
const DOLLARS = /\$|\bUSD\b|\bdollars?\b/i;
export const hasDollars = (s: string): boolean => DOLLARS.test(s);

/** A model-typed box name without its dollar text: any bracketed part that carries dollars goes, then everything from the first
 * dollar token on. Dollars on the map come only from the filings (review I3). Empty when nothing else is left. */
export function withoutDollars(label: string): string {
  const cut = label.replace(/\s*[([][^)\]]*[)\]]/g, (m) => (hasDollars(m) ? "" : m));
  const at = cut.search(DOLLARS);
  return (at < 0 ? cut : cut.slice(0, at)).replace(/[\s,:;·—–-]+$/u, "").trim();
}

/** Each box named as its filing names it, where a solid line's filing carries the name (registrant and client ids). */
export function withFiledNames(nodes: readonly NodeView[], links: readonly LinkView[]): NodeView[] {
  const filed = new Map<string, string>();
  for (const l of links) {
    if (!isSolid(l.tier)) continue;
    if (l.filedFirm !== undefined && l.filedFirmName) filed.set(`registrant:${l.filedFirm}`, l.filedFirmName);
    if (l.filedClient !== undefined && l.filedClientName) filed.set(`client:${l.filedClient}`, l.filedClientName);
  }
  return nodes.map((n) => {
    const name = filed.get(n.id);
    return name && name !== n.label ? { ...n, label: name } : n;
  });
}

/**
 * The stream stamps every model-written node "tentative" (Task 11), so a node is drawn solid when it is
 * ground_truth itself or when a ground_truth link touches it.
 */
export function displayTier(node: Pick<NodeView, "id" | "tier">, links: readonly Pick<LinkView, "from" | "to" | "tier">[]): Tier {
  if (node.tier === "ground_truth") return "ground_truth";
  return links.some((l) => l.tier === "ground_truth" && (l.from === node.id || l.to === node.id)) ? "ground_truth" : node.tier;
}
