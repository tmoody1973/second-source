// The server's verdict on one map link (product rule 1): solid only when the cited record exists and shows both ends.
// The model's own `solid` or `tier` value never reaches this function.
import { parseNodeId, type NodeId, type Relationship } from "@/lib/domain";
import type { SourceRecord } from "@/lib/records/cache";
import type { FecCandidateCommittee, FecDisbursement } from "@/lib/sources/fec";
import { billMatch, parseBillId, type BillFacts, type BillRef, type LdaFiling } from "@/lib/sources/lda";

export type LinkToCheck = { from: NodeId; to: NodeId; recordRef: string; relationship: Relationship };
export type LinkVerdict =
  // `via` is set on FEC lines only: "candidate" when FEC files the recipient committee under the member's candidate id (campaign,
  // authorized, joint), "sponsor" when the member sponsors it (a leadership PAC). The board labels the two differently.
  | { verdict: "solid"; via?: "candidate" | "sponsor" }
  // Dashed: the filing names the bill's number, but the bill's own record is not on file to check it against, or the text ties
  // the number to another Act, a law or a Congress (review C1).
  | { verdict: "dashed"; why: string }
  | { verdict: "dropped"; reason: "record_not_on_file" | "record_does_not_show_link" };

/** The prefixes of a RecordRef. Anything else (an Exa web result, a bare uuid) is not a filed record (rule 2). */
export const isRecordRef = (ref: string): boolean => /^(lda|fec|congress|senate):\S+$/.test(ref);

export const billRef = (identifier: string): BillRef | null => parseBillId(identifier);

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

/**
 * What an FEC line is checked against, supplied by whoever draws it (never decided here): the PAC's committee id, the member's
 * roster FEC ids (congress-legislators), and the committees FEC files under those ids (`getCandidateCommittees`, which applies
 * the A/P/J/D rule of decision 055). Whether the PAC is the company's is a person's call (rule 3) and is not checked here.
 */
export type FecCheck = { pacCommitteeId: string; memberFecIds: readonly string[]; committees: readonly FecCandidateCommittee[] };

const nonEmpty = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

/**
 * "The PAC gave to the member", by ids only: a Schedule B row filed by the PAC names a recipient committee id; FEC files that
 * committee under a candidate id; that candidate id is the member's roster FEC id. Never a name. Decision 057.
 */
function fecVerdict(link: LinkToCheck, payload: unknown, fec: FecCheck | undefined): LinkVerdict {
  const notShown: LinkVerdict = { verdict: "dropped", reason: "record_does_not_show_link" };
  const [a, b] = [parseNodeId(link.from), parseNodeId(link.to)];
  if (!fec || link.relationship !== "donated_to" || a?.kind !== "fec_committee" || b?.kind !== "member") return notShown;
  if (!nonEmpty(fec.pacCommitteeId) || a.identifier !== fec.pacCommitteeId) return notShown;
  // A Schedule A row has no recipient committee id: an employee's gift is never a PAC-to-member line.
  const row = payload as Partial<FecDisbursement> | null;
  if (row === null || typeof row !== "object" || row.committee_id !== fec.pacCommitteeId || !nonEmpty(row.recipient_committee_id)) return notShown;
  if (typeof row.amount !== "number" || !Number.isFinite(row.amount) || !nonEmpty(row.date)) return notShown;
  const mine = new Set(fec.memberFecIds.filter(nonEmpty)); // an empty id is no identifier: two blanks never match (rule 3)
  const hit = fec.committees.find((c) => c.committee_id === row.recipient_committee_id && c.candidate_ids.some((id) => nonEmpty(id) && mine.has(id)));
  return hit ? { verdict: "solid", via: hit.link } : notShown;
}

/** `bill`: the Congress.gov record of the link's bill end, when it has one. Without it a bill line is never solid. */
export function checkLink(link: LinkToCheck, record: SourceRecord | null, bill?: BillFacts | null, fec?: FecCheck): LinkVerdict {
  if (!isRecordRef(link.recordRef) || record === null) return { verdict: "dropped", reason: "record_not_on_file" };
  const notShown: LinkVerdict = { verdict: "dropped", reason: "record_does_not_show_link" };
  if (record.source === "fec") return fecVerdict(link, record.payload, fec);
  // Structured checks for Congress and Senate come later (ledger blocker); until then they fail closed.
  if (record.source !== "lda") return notShown;
  const [a, b] = [parseNodeId(link.from), parseNodeId(link.to)];
  if (a === null || b === null || link.from === link.to || !fits(link.relationship, a.kind, b.kind)) return notShown;
  const f = record.payload as LdaFiling;
  const [party, other] = a.kind === "bill" ? [b, a] : [a, b];
  if (!ldaShows(f, party.kind, party.identifier)) return notShown;
  return other.kind === "bill" ? billVerdict(f, other.identifier, bill) : ldaShows(f, other.kind, other.identifier) ? { verdict: "solid" } : notShown;
}
