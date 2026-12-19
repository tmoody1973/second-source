// The committee board's map, drawn by the server from records already read (committeeMoney), with no model call (decision 062).
// Boxes: the company's lobbying client record, the PAC only after a person says yes (rule 3, decision 016), the committee by the
// roster's code (decision 058), and each member with an employee-gift row or a PAC row the record check accepts. Lines: PAC to
// member only, one per pair, citing that pair's first Schedule B row (decision 057). Never a company-to-PAC line, never a name
// match, no dollars and no ranking: members in alphabetical order. Every line goes out tentative; checkStream decides solid with
// the same checkLink as the model's lines, given committeeMapChecks. Pure: nothing here reads a source or changes its input.
import { nodeId, type RecordRef } from "@/lib/domain";
import { checkLink, type FecCheck } from "@/lib/map/check-link";
import type { CheckDeps } from "@/lib/map/check-stream";
import type { SourceRecord } from "@/lib/records/cache";
import type { FecDisbursement } from "@/lib/sources/fec";
import { alphabetical } from "./board/cells";
import type { CommitteeMoney, MemberMoney } from "./committee-money";
import type { ConfirmedCompany } from "./companies";
import type { PacEvidence } from "./pac-evidence";

export type CommitteeMapInput = {
  money: CommitteeMoney;
  company: ConfirmedCompany;
  /** `confirmed`: the person's answer; null until they answer. Only `true` draws the PAC. */
  /** null: the company has no PAC set up (decision 066): no PAC box, no PAC line. */
  pac: { evidence: PacEvidence; confirmed: boolean | null } | null;
};

const SENATE_COMMITTEE = /^S[A-Z]{3}$/; // as lib/map/backing.ts: a box only for a code the roster names
const SPONSORED = "committee sponsored by this member"; // the board's own label (lib/money/board/words.ts)
const s = JSON.stringify;
const memberNode = (bioguide: string) => `member:${bioguide}`;
const fecRef = (row: FecDisbursement): RecordRef => `fec:${row.sub_id}`;

/** One Schedule B row as the record check reads it. ponytail: checkLink reads `source` and `payload` only; this record is never
 *  stored, so it carries no fetch time of its own. */
const rowRecord = (row: FecDisbursement): SourceRecord => ({ ref: fecRef(row), source: "fec", nativeId: row.sub_id, url: row.pdf_url ?? "", fetchedAt: "", payload: row });

const fecCheckFor = (money: CommitteeMoney, m: MemberMoney): FecCheck | undefined =>
  money.company.pacCommitteeId ? { pacCommitteeId: money.company.pacCommitteeId, memberFecIds: m.fecCandidateIds, committees: m.committees } : undefined;

/** The company's lobbying client records on its own forms, by client id, under the name as filed (rule 3: two ids, two boxes). */
function clientsOf(money: CommitteeMoney): Map<number, string> {
  const clients = new Map<number, string>();
  for (const f of money.lobbyistsNamed.flatMap((l) => l.forms)) if (!clients.has(f.client.id)) clients.set(f.client.id, f.client.name);
  return clients;
}

const committeeBacked = (money: CommitteeMoney): string | null => (SENATE_COMMITTEE.test(money.committee.code) ? money.committee.name : null);

/** Box backing from this same read only, in checkStream's `backing` shape: the name a record gives the id, or null. Nothing is read
 *  or joined by name: an id is backed only when this read holds a record of that very id. */
function readBacking(money: CommitteeMoney, pac: CommitteeMapInput["pac"]): (id: string) => Promise<string | null> {
  const names = new Map<string, string>([
    ...[...clientsOf(money)].map(([id, name]) => [`client:${id}`, name] as const),
    ...money.members.flatMap((m) => (m.lastName !== null ? [[memberNode(m.bioguide), m.name] as const] : [])), // in the roster snapshot
    ...(pac && pacShown({ money, pac }) ? [[`fec_committee:${pac.evidence.committee.id}`, pac.evidence.committee.name] as const] : []),
  ]);
  const committee = committeeBacked(money);
  if (committee !== null) names.set(`committee:${money.committee.code}`, committee);
  return async (id) => names.get(id) ?? null;
}

/**
 * What checkStream needs to judge these lines exactly as it judges the model's: the PAC's own Schedule B rows this answer read;
 * for each member box, that same member's roster FEC ids and the committees FEC files under them (the Task 2 carry-forward:
 * never another member's ids), only once the person said yes to the PAC; and each box's backing from this read.
 */
export function committeeMapChecks(money: CommitteeMoney, pac: CommitteeMapInput["pac"]): Pick<CheckDeps, "lookup" | "fec"> & { backing: (id: string) => Promise<string | null> } {
  const rows = money.members.flatMap((m) => (m.pac.status === "checked" ? m.pac.rows : []));
  const records = new Map(rows.map((r) => [fecRef(r), rowRecord(r)] as const));
  const byNode = new Map(money.members.map((m) => [memberNode(m.bioguide), m] as const));
  return {
    lookup: async (refs) => new Map(refs.flatMap((ref) => { const r = records.get(ref); return r ? [[ref, r] as const] : []; })),
    fec: pacShown({ money, pac }) ? (id) => { const m = byNode.get(id); return m ? fecCheckFor(money, m) : undefined; } : undefined,
    backing: readBacking(money, pac),
  };
}

type Accepted = { row: FecDisbursement; via: "candidate" | "sponsor" };

/** A member's PAC rows the record check makes solid, oldest first (then by sub_id), each with how the recipient is the member's. */
function acceptedRows(money: CommitteeMoney, m: MemberMoney): Accepted[] {
  const fec = fecCheckFor(money, m);
  if (!fec || m.pac.status !== "checked") return [];
  const link = (row: FecDisbursement) => ({ from: nodeId("fec_committee", fec.pacCommitteeId), to: nodeId("member", m.bioguide), recordRef: fecRef(row), relationship: "donated_to" as const });
  return [...m.pac.rows]
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.sub_id.localeCompare(b.sub_id))
    .flatMap((row) => {
      const v = checkLink(link(row), rowRecord(row), null, fec);
      return v.verdict === "solid" ? [{ row, via: v.via ?? "candidate" }] : [];
    });
}

/** Rule 5: a member any of whose drawn channels could not be read is not drawn, so a missing line never reads as "none". A PAC
 *  report read only in part (page cap) counts as unread for a member with no row in the part read: the rest may hold one. */
const unread = (m: MemberMoney, pacShown: boolean, accepted: number): boolean =>
  m.employees.status === "could_not_check" || (pacShown && (m.pac.status === "could_not_check" || (m.pac.status === "checked" && m.pac.partial === true && accepted === 0)));

/** The recipient committees as FEC's committee record names them, by id, each labelled when the member sponsors it. */
function recipients(m: MemberMoney, rows: readonly Accepted[]): string | null {
  const seen = new Map<string, string>();
  for (const { row, via } of rows) {
    const c = m.committees.find((x) => x.committee_id === row.recipient_committee_id);
    if (c && !seen.has(c.committee_id)) seen.set(c.committee_id, via === "sponsor" ? `${c.name} (${SPONSORED})` : c.name);
  }
  if (seen.size === 0) return null;
  return `${seen.size === 1 ? "Recipient committee" : "Recipient committees"}: ${[...seen.values()].join("; ")}`;
}

/** The company's lobbying client records on its own forms, one box per client id (rule 3: two ids are never one box). */
function companyNodes(money: CommitteeMoney): string[] {
  return [...clientsOf(money)].sort(([a], [b]) => a - b).map(([id, name]) => `cm_client_${id} = MapNode(${s(`client:${id}`)}, "organization", ${s(name)}, "Lobbying client record", "tentative")\n`);
}

function committeeNode(money: CommitteeMoney): string[] {
  const name = committeeBacked(money);
  if (name === null) return [];
  return [`cm_committee = MapNode(${s(`committee:${money.committee.code}`)}, "committee", ${s(name)}, "Members as congress-legislators lists them", "tentative")\n`];
}

/** The PAC is drawn only when the person said yes to the PAC the money was read with: anything else is a caller's mistake. */
function pacShown({ money, pac }: Pick<CommitteeMapInput, "money" | "pac">): boolean {
  if (pac?.confirmed !== true) return false;
  if (money.company.pacCommitteeId !== pac.evidence.committee.id) {
    throw new Error(`committee map: the person confirmed ${pac.evidence.committee.id}, but the money was read with ${money.company.pacCommitteeId ?? "no PAC"}`);
  }
  return true;
}

type Drawn = { m: MemberMoney; rows: Accepted[]; employees: boolean };

/** The members drawn, alphabetical, and how many were held back because a drawn channel could not be read in full (rule 5). */
function membersOf(input: CommitteeMapInput, shown: boolean): { drawn: Drawn[]; heldBack: number } {
  let heldBack = 0;
  const drawn = alphabetical(input.money.members).flatMap((m) => {
    const rows = shown ? acceptedRows(input.money, m) : [];
    if (unread(m, shown, rows.length)) return (heldBack += 1, []);
    const employees = m.employees.status === "checked" && m.employees.rows.length > 0;
    return rows.length > 0 || employees ? [{ m, rows, employees }] : [];
  });
  return { drawn, heldBack };
}

/** How many members committeeMapLines leaves out because a channel it draws from could not be read in full: the map says so. */
export const committeeMapHeldBack = (input: CommitteeMapInput): number => membersOf(input, pacShown(input)).heldBack;

export function committeeMapLines(input: CommitteeMapInput): readonly string[] {
  const { money, pac } = input;
  const shown = pac !== null && pacShown(input) ? pac : null;
  const pacId = shown ? `fec_committee:${shown.evidence.committee.id}` : "";
  const members = membersOf(input, shown !== null).drawn;
  const memberNodes = members.map(({ m, rows, employees }) => {
    const sub = [recipients(m, rows), employees ? "Employee gifts on file" : null].filter((x) => x !== null).join(" · ");
    return `cm_m_${m.bioguide} = MapNode(${s(memberNode(m.bioguide))}, "member", ${s(m.name)}, ${s(sub)}, "tentative")\n`;
  });
  const pacNode = shown ? [`cm_pac = MapNode(${s(pacId)}, "organization", ${s(shown.evidence.committee.name)}, "PAC, confirmed by a person", "tentative")\n`] : [];
  const links = members.flatMap(({ m, rows }) => {
    const first = rows[0];
    return first ? [`cm_l_${m.bioguide} = MapLink(${s(pacId)}, ${s(memberNode(m.bioguide))}, "donated_to", ${s(fecRef(first.row))}, "tentative", null, null, ${s(first.row.date)})\n`] : [];
  });
  return [...companyNodes(money), ...pacNode, ...committeeNode(money), ...memberNodes, ...links];
}
