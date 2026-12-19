// Shared vocabulary for the map. Every later task imports from here.

export const NODE_KINDS = [
  "organization",
  "member",
  "lobbyist",
  "lobbying_firm",
  "committee",
  "bill",
  "lead",
] as const;
export type NodeKind = (typeof NODE_KINDS)[number];

export const TIERS = ["ground_truth", "corroborated", "tentative", "lead"] as const;
export type Tier = (typeof TIERS)[number];

export const RELATIONSHIPS = [
  "donated_to",
  "hired",
  "lobbied_on",
  "holds_position",
  "held_position_at",
  "sits_on",
  "sponsored",
  "voted_on",
  "same_as",
  "lists_lobbyist",
] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];

export const CHECK_RESULTS = [
  "rules_it_out",
  "does_not_rule_it_out",
  "needs_you",
  "could_not_check",
  "not_run",
] as const;
export type CheckResult = (typeof CHECK_RESULTS)[number];

export const LEAD_STATUSES = ["open", "holds", "dropped"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export type RecordRef = `lda:${string}` | `fec:${string}` | `congress:${string}` | `senate:${string}`;

// A node id is "<prefix>:<identifier>". The prefix says which filed identifier it is,
// so two records can only share a node by sharing that identifier (rule 3).
const PREFIX = {
  client: "organization",
  registrant: "lobbying_firm",
  lobbyist: "lobbyist",
  bill: "bill",
  member: "member",
  fec_committee: "organization",
  committee: "committee",
  lead: "lead",
} as const;
export type NodeIdPrefix = keyof typeof PREFIX;

declare const nodeIdBrand: unique symbol;
export type NodeId = string & { readonly [nodeIdBrand]: true };

/** Build a node id. `kind` is the id prefix (client, registrant, bill, ...). */
export function nodeId(kind: NodeIdPrefix, identifier: string): NodeId {
  if (!Object.hasOwn(PREFIX, kind)) throw new Error(`Unknown node id kind: ${kind}`);
  if (identifier.trim() === "") throw new Error("A node id needs an identifier");
  return `${kind}:${identifier}` as NodeId;
}

export function parseNodeId(id: string): { kind: NodeIdPrefix; identifier: string } | null {
  const i = id.indexOf(":");
  if (i < 1) return null;
  const kind = id.slice(0, i);
  const identifier = id.slice(i + 1);
  if (!Object.hasOwn(PREFIX, kind) || identifier.trim() === "") return null;
  return { kind: kind as NodeIdPrefix, identifier };
}

/** The node kind a given id prefix draws as. */
export function kindOfPrefix(prefix: NodeIdPrefix): NodeKind {
  return PREFIX[prefix];
}

const LABELS: Record<Relationship, string> = {
  donated_to: "gave",
  hired: "hired",
  lobbied_on: "lobbied on",
  holds_position: "holds position",
  held_position_at: "held position at",
  sits_on: "sits on",
  sponsored: "sponsored",
  voted_on: "voted on",
  same_as: "confirmed same as",
  lists_lobbyist: "lists as lobbyist", // a filing names a lobbyist; "hired" would say more than it does
};

/** Records-and-dates wording only. Never "for" or "against" (rule 4). */
export function relationshipLabel(r: Relationship): string {
  return LABELS[r];
}
