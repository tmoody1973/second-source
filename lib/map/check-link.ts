// The server's verdict on one map link (product rule 1): solid only when the cited record exists and shows both ends.
// The model's own `solid` or `tier` value never reaches this function.
import { parseNodeId, type NodeId, type Relationship } from "@/lib/domain";
import type { SourceRecord } from "@/lib/records/cache";
import { billMatch, type BillFacts, type BillRef, type LdaFiling } from "@/lib/sources/lda";

export type LinkToCheck = { from: NodeId; to: NodeId; recordRef: string; relationship: Relationship };
export type LinkVerdict =
  | { verdict: "solid" }
  // Dashed: the filing names the bill's number, but the bill's own record is not on file to check it against, or the text ties
  // the number to another Act, a law or a Congress (review C1).
  | { verdict: "dashed"; why: string }
  | { verdict: "dropped"; reason: "record_not_on_file" | "record_does_not_show_link" };

/** The prefixes of a RecordRef. Anything else (an Exa web result, a bare uuid) is not a filed record (rule 2). */
export const isRecordRef = (ref: string): boolean => /^(lda|fec|congress|senate):\S+$/.test(ref);

const BILL = /^(s|hr|sjres|hjres)(\d+)-(\d+)$/;
export const billRef = (identifier: string): BillRef | null => {
  const m = BILL.exec(identifier);
  return m ? { type: m[1] as BillRef["type"], number: Number(m[2]), congress: Number(m[3]) } : null;
};

const lobbyistIds = (f: LdaFiling): Set<string> =>
  new Set(
    (f.lobbying_activities ?? []).flatMap((a) =>
      ((a as { lobbyists?: { lobbyist?: { id?: number } }[] }).lobbyists ?? []).flatMap((l) => (l.lobbyist?.id !== undefined ? [String(l.lobbyist.id)] : [])),
    ),
  );

/** An id matches only when the filing has one: a missing id must never equal the text "undefined". */
const idIs = (id: number | undefined, identifier: string): boolean => id !== undefined && id !== null && String(id).trim() !== "" && String(id) === identifier;

/** Does this lda.gov filing show the entity? Only fields the filing itself carries count. */
function ldaShows(f: LdaFiling, kind: string, identifier: string): boolean {
  if (kind === "client") return idIs(f.client?.id, identifier);
  if (kind === "registrant") return idIs(f.registrant?.id, identifier);
  if (kind === "lobbyist") return lobbyistIds(f).has(identifier);
  return false; // a member, committee or lead is not something an lda.gov filing identifies
}

const PARTY = new Set(["client", "registrant"]);

/** Which relationships a filing can back for which pair of endpoint kinds (rule 1). Anything else is not a shown link. */
function fits(relationship: Relationship, a: string, b: string): boolean {
  if (relationship === "hired") return PARTY.has(a) && PARTY.has(b) && a !== b;
  if (relationship === "lobbied_on") return (PARTY.has(a) && b === "bill") || (a === "bill" && PARTY.has(b));
  if (relationship === "lists_lobbyist") return (PARTY.has(a) && b === "lobbyist") || (a === "lobbyist" && PARTY.has(b));
  return false;
}

/** The bill end of a link: the bill's own record says when it was introduced and what it is called (review C1). */
function billVerdict(f: LdaFiling, identifier: string, bill: BillFacts | null | undefined): LinkVerdict {
  const ref = billRef(identifier);
  const m = ref === null ? null : billMatch(f, ref, bill ?? undefined);
  if (m === null || m.tier === "no") return { verdict: "dropped", reason: "record_does_not_show_link" };
  if (m.tier === "near") return { verdict: "dashed", why: `The filing ${m.why}.` };
  return bill ? { verdict: "solid" } : { verdict: "dashed", why: "The bill's own record is not on file, so the filing's dates are not checked against it." };
}

/** `bill`: the Congress.gov record of the link's bill end, when it has one. Without it a bill line is never solid. */
export function checkLink(link: LinkToCheck, record: SourceRecord | null, bill?: BillFacts | null): LinkVerdict {
  if (!isRecordRef(link.recordRef) || record === null) return { verdict: "dropped", reason: "record_not_on_file" };
  const notShown: LinkVerdict = { verdict: "dropped", reason: "record_does_not_show_link" };
  // Structured checks per source (FEC, Congress, Senate) come later (ledger blocker); until then they fail closed.
  if (record.source !== "lda") return notShown;
  const [a, b] = [parseNodeId(link.from), parseNodeId(link.to)];
  if (a === null || b === null || link.from === link.to || !fits(link.relationship, a.kind, b.kind)) return notShown;
  const f = record.payload as LdaFiling;
  const [party, other] = a.kind === "bill" ? [b, a] : [a, b];
  if (!ldaShows(f, party.kind, party.identifier)) return notShown;
  return other.kind === "bill" ? billVerdict(f, other.identifier, bill) : ldaShows(f, other.kind, other.identifier) ? { verdict: "solid" } : notShown;
}
