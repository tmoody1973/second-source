// The server's verdict on one map link (product rule 1): solid only when the cited record exists and shows both ends.
// The model's own `solid` or `tier` value never reaches this function.
import { parseNodeId, type NodeId, type Relationship } from "@/lib/domain";
import type { SourceRecord } from "@/lib/records/cache";
import { billMatches, type BillRef, type LdaFiling } from "@/lib/sources/lda";

export type LinkToCheck = { from: NodeId; to: NodeId; recordRef: string; relationship: Relationship };
export type LinkVerdict =
  | { verdict: "solid" }
  // ponytail: nothing returns "dashed" yet; the checks that earn a dashed line arrive with the leads work (Phase 2).
  | { verdict: "dashed"; why: string }
  | { verdict: "dropped"; reason: "record_not_on_file" | "record_does_not_show_link" };

/** The prefixes of a RecordRef. Anything else (an Exa web result, a bare uuid) is not a filed record (rule 2). */
export const isRecordRef = (ref: string): boolean => /^(lda|fec|congress|senate):\S+$/.test(ref);

const BILL = /^(s|hr|sjres|hjres)(\d+)-(\d+)$/;
const billRef = (identifier: string): BillRef | null => {
  const m = BILL.exec(identifier);
  return m ? { type: m[1] as BillRef["type"], number: Number(m[2]), congress: Number(m[3]) } : null;
};

const lobbyistIds = (f: LdaFiling): Set<string> =>
  new Set(
    (f.lobbying_activities ?? []).flatMap((a) =>
      ((a as { lobbyists?: { lobbyist?: { id?: number } }[] }).lobbyists ?? []).flatMap((l) => (l.lobbyist?.id !== undefined ? [String(l.lobbyist.id)] : [])),
    ),
  );

/** Does this lda.gov filing show the entity? Only fields the filing itself carries count. */
function ldaShows(f: LdaFiling, kind: string, identifier: string): boolean {
  if (kind === "client") return String(f.client?.id) === identifier;
  if (kind === "registrant") return String(f.registrant?.id) === identifier;
  if (kind === "lobbyist") return lobbyistIds(f).has(identifier);
  if (kind === "bill") {
    const ref = billRef(identifier);
    return ref !== null && billMatches(f, ref);
  }
  return false; // a member, committee or lead is not something an lda.gov filing identifies
}

const leaves = (v: unknown, out: Set<string> = new Set()): Set<string> => {
  if (typeof v === "string" || typeof v === "number") out.add(String(v).toLowerCase());
  else if (Array.isArray(v)) v.forEach((x) => leaves(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => leaves(x, out));
  return out;
};

// ponytail: for fec, congress and senate records, an id counts as shown when it equals a field value in the record.
function otherShows(payload: unknown, kind: string, identifier: string): boolean {
  if (kind !== "member" && kind !== "fec_committee" && kind !== "committee") return false;
  return leaves(payload).has(identifier.toLowerCase());
}

export function checkLink(link: LinkToCheck, record: SourceRecord | null): LinkVerdict {
  if (!isRecordRef(link.recordRef) || record === null) return { verdict: "dropped", reason: "record_not_on_file" };
  const ends = [parseNodeId(link.from), parseNodeId(link.to)];
  const shown = ends.every((e) => {
    if (e === null || e.kind === "lead") return false;
    return record.source === "lda" ? ldaShows(record.payload as LdaFiling, e.kind, e.identifier) : otherShows(record.payload, e.kind, e.identifier);
  });
  return shown ? { verdict: "solid" } : { verdict: "dropped", reason: "record_does_not_show_link" };
}
