// The labelled blocks under the board's table, each never added to anything: shared joint committees, rows set apart, and
// "how this was counted" (the details section, closed by default). Pure.
import type { CommitteeMoney, MemberMoney } from "@/lib/money/committee-money";
import { ROSTER_GAPS, UNATTRIBUTED_LABEL, UNATTRIBUTED_NOTE, type Apart, type LobbyistGift } from "@/lib/money/channels";
import type { FecReceipt } from "@/lib/sources/fec";
import type {
  ApartLine, BoardDetails, LobbyistsCell, CrossCheckResult, BoardRow, BoardSourceRow, GiftsMatchingNoMember, SharedBlock, SharedCommittee,
} from "@/lib/openui/committee-board-schema";
import { checkedCell, disbursementRow, fecRow, lobbyistRow, unchecked, type PacAnswer } from "./cells";
import { APART_NOTE, BLOCK_UNCHECKED, NO_MEMBER_WAITING, NO_MEMBER_UNCONFIRMED, CROSS_CHECK_LABEL, CROSS_CHECK_UNCHECKED, howCounted, pick, SHARED_NOTE } from "./words";

type Column = ApartLine["column"];
const figureOf = (a: Apart<{ amount: number }>, rows: BoardSourceRow[]) => ({ amountUsd: a.total, rowCount: rows.length, sourceRefs: rows });

const isUnread = (c: LobbyistsCell) => c.kind === "could_not_check";
const isPartial = (c: LobbyistsCell) => c.kind === "could_not_check" || ("partial" in c && c.partial === true);
const reasonOf = (cells: readonly LobbyistsCell[]) => cells.flatMap((c) => (c.kind === "could_not_check" ? [c.reason] : []))[0] ?? "no_members";
const partialMark = (on: boolean) => (on ? { partial: true as const } : {});

/** Shared joint committees, by their own name. Whether the list is complete is read from the members' via-joint cells: unknown
 *  when no member's transfers were read; partial when some were not, or were cut short. */
export function sharedBlock(money: CommitteeMoney, rows: readonly BoardRow[], plain: boolean): SharedBlock {
  const base = { label: "shared joint committee", note: pick(SHARED_NOTE, plain) };
  const cells = rows.map((r) => r.viaJoint.cell);
  if (cells.every(isUnread)) return { ...base, result: { kind: "could_not_check", reason: reasonOf(cells), note: pick(BLOCK_UNCHECKED.shared, plain) } };
  const committees = [...money.sharedJointCommittees]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c): SharedCommittee => ({
      committeeId: c.committee_id,
      name: c.name,
      membersTransferredTo: c.transfersTo.length,
      cell: checkedCell(c.total, c.rows.map(fecRow), c.unlinked.count, c.partial) as SharedCommittee["cell"], // never could_not_check here
      memo: c.memo.rows.length > 0 ? figureOf(c.memo, c.memo.rows.map(fecRow)) : null,
    }));
  return { ...base, result: { kind: "checked", committees, ...partialMark(cells.some(isPartial)) } };
}

/** The count of lobbyists' gifts that matched no member is right only when every member's gifts were read and matched: unknown
 *  otherwise (it would count an unmatched member's gifts, or none at all); partial when a lobbyist's reports went unread. */
function noMemberCount(money: CommitteeMoney, rows: readonly BoardRow[], plain: boolean, asked: boolean): GiftsMatchingNoMember {
  const cells = rows.map((r) => r.lobbyists);
  if (cells.length === 0 || cells.some(isUnread)) return { kind: "could_not_check", reason: reasonOf(cells), note: pick(BLOCK_UNCHECKED.noMember, plain) };
  const waiting = cells.some((c) => c.kind === "not_counted") ? { waiting: pick(asked ? NO_MEMBER_WAITING : NO_MEMBER_UNCONFIRMED, plain) } : {};
  return { kind: "checked", count: money.lobbyistGiftsElsewhere, ...partialMark(cells.some(isPartial)), ...waiting };
}

/** Every set-apart sum of one member, by column; the PAC's only once a person has said yes. */
function apartOf(m: MemberMoney, answer: PacAnswer): ApartLine[] {
  const line = (column: Column, kind: ApartLine["kind"], a: Apart<{ amount: number }>, rows: BoardSourceRow[], type: string | null = null): ApartLine[] =>
    rows.length === 0 ? [] : [{ bioguideId: m.bioguide, name: m.name, column, kind, type, ...figureOf(a, rows) }];
  const fec = (column: Column, a: Apart<FecReceipt>) => line(column, "memo", a, a.rows.map(fecRow));
  const lob = (kind: ApartLine["kind"], a: Apart<LobbyistGift>, type: string | null = null) => line("lobbyists", kind, a, a.rows.map(lobbyistRow), type);
  const { employees: e, viaJoint: v, pac: p, lobbyists: l } = m;
  return [
    ...(e.status === "checked" ? fec("employees", e.memo) : []),
    ...(v.status === "checked" ? v.committees.flatMap((c) => fec("viaJoint", c.memo)) : []),
    ...(answer === true && p.status === "checked" ? line("pac", "memo", p.memo, p.memo.rows.map((x) => disbursementRow(x))) : []),
    ...(l.status === "checked" ? [...lob("before_named", l.before_named), ...l.otherItems.flatMap((o) => lob("other_type", o, o.type))] : []),
  ];
}

export const apartBlock = (ms: readonly MemberMoney[], answer: PacAnswer, plain: boolean) =>
  ({ note: pick(APART_NOTE, plain), lines: ms.flatMap((m) => apartOf(m, answer)) });

type Unlinked = BoardDetails["unlinked"][number];
function unlinkedOf(m: MemberMoney, answer: PacAnswer): Unlinked[] {
  const entry = (column: Unlinked["column"], refs: string[]): Unlinked[] =>
    refs.length === 0 ? [] : [{ bioguideId: m.bioguide, name: m.name, column, count: refs.length, refs: refs as Unlinked["refs"] }];
  const { employees: e, viaJoint: v, pac: p, lobbyists: l } = m;
  return [
    ...(e.status === "checked" ? entry("employees", e.unlinked.rows.map((x) => `fec:${x.sub_id}`)) : []),
    ...(v.status === "checked" ? entry("viaJoint", v.committees.flatMap((c) => c.unlinked.rows.map((x) => `fec:${x.sub_id}`))) : []),
    ...(answer === true && p.status === "checked" ? entry("pac", p.unlinked.rows.map((x) => `fec:${x.sub_id}`)) : []),
    ...(l.status === "checked" ? entry("lobbyists", l.unlinked.rows.map((x) => `lda:${x.filing_uuid}`)) : []),
  ];
}

function nearOf(m: MemberMoney): BoardDetails["near"] {
  if (m.lobbyists.status !== "checked") return [];
  return m.lobbyists.near.map((x) => ({
    bioguideId: m.bioguide, name: m.name, lobbyist: x.lobbyist.name, why: x.why ?? "", amountUsd: x.amount, date: x.date, ref: `lda:${x.filing_uuid}`, url: x.filing_document_url,
  }));
}

function unreadLobbyists(ms: readonly MemberMoney[]): BoardDetails["unreadLobbyists"] {
  const all = ms.flatMap((m) => (m.lobbyists.status === "checked" ? m.lobbyists.unreadLobbyists : []));
  return [...new Map(all.map((u) => [u.id, { id: u.id, name: u.name, reason: u.reason }])).values()];
}

/** The receiving side's own sum, none, or could not check; a cut-short read is partial, so a zero there is never "none". */
function crossCheckResult(pac: Extract<MemberMoney["pac"], { status: "checked" }>, plain: boolean): CrossCheckResult {
  const t = pac.receivedSideTotal;
  if (t === null) return { kind: "could_not_check", reason: "receiving_side_unread", note: pick(CROSS_CHECK_UNCHECKED, plain) };
  const mark = pac.receivedSidePartial ? { partial: true as const } : {};
  // ponytail: a receiving side whose rows net to $0 (a gift and its refund) also reads none; carry a row count if that shows up.
  return t === 0 ? { kind: "none", ...mark } : { kind: "figure", amountUsd: t, ...mark };
}

function pacCrossCheck(ms: readonly MemberMoney[], answer: PacAnswer, plain: boolean): BoardDetails["pacCrossCheck"] {
  if (answer !== true) return null;
  // A member whose PAC channel could not be checked is listed as such, never left out (final review 10).
  const rows = ms.flatMap((m) => (m.pac.status === "checked" ? [{ bioguideId: m.bioguide, name: m.name, result: crossCheckResult(m.pac, plain) }] : m.pac.status === "could_not_check" ? [{ bioguideId: m.bioguide, name: m.name, result: unchecked(m.pac, plain) }] : []));
  return { label: pick(CROSS_CHECK_LABEL, plain), rows };
}

function unattributed(money: CommitteeMoney, plain: boolean): BoardDetails["unattributed"] {
  const u = money.unattributed;
  const result: BoardDetails["unattributed"]["result"] = u.status === "could_not_check" ? unchecked(u, plain) : {
    kind: "checked",
    committeeCount: u.rows.length,
    committees: [...u.rows].sort((a, b) => a.committeeName.localeCompare(b.committeeName)).map((c) => ({
      committeeId: c.committeeId, committeeName: c.committeeName, designation: c.designation, amountUsd: c.amountUsd, rowCount: c.rowCount, sourceRefs: c.rows.map(fecRow), unlinkedRows: c.unlinked.count,
    })),
    ...(u.partial ? { partial: true as const } : {}),
  };
  return { label: UNATTRIBUTED_LABEL, note: UNATTRIBUTED_NOTE, result };
}

/** Some employer read failed or stopped at its page cap, so the spellings' row counts leave rows out (final review 10). A seat with
 *  nothing to ask (a roster gap) is not a failed read. */
function employerReadCut(money: CommitteeMoney, ms: readonly MemberMoney[]): boolean {
  const cut = (c: MemberMoney["employees"] | MemberMoney["viaJoint"]) => (c.status === "could_not_check" ? !ROSTER_GAPS.has(c.reason) : c.partial === true);
  return ms.some((m) => cut(m.employees) || cut(m.viaJoint)) || money.sharedJointCommittees.some((c) => c.partial === true);
}

/** `asked`: the board carries a client question (a resolved company); false for a company set up, which has none. */
export function detailsBlock(money: CommitteeMoney, ms: readonly MemberMoney[], rows: readonly BoardRow[], answer: PacAnswer, plain: boolean, asked = false): BoardDetails {
  const sharedUnlinked = money.sharedJointCommittees.filter((c) => c.unlinked.count > 0)
    .map((c): Unlinked => ({ bioguideId: null, name: c.name, column: "shared", count: c.unlinked.count, refs: c.unlinked.rows.map((x) => `fec:${x.sub_id}` as const) }));
  return {
    employersAsFiled: money.employersAsFiled.map((e) => ({ ...e })),
    ...(employerReadCut(money, ms) ? { employersPartial: true as const } : {}),
    nearClients: money.nearClients.map((c) => ({ id: c.id, name: c.name })),
    near: ms.flatMap(nearOf),
    unlinked: [...ms.flatMap((m) => unlinkedOf(m, answer)), ...sharedUnlinked],
    unreadLobbyists: unreadLobbyists(ms),
    giftsMatchingNoMember: noMemberCount(money, rows, plain, asked),
    pacCrossCheck: pacCrossCheck(ms, answer, plain),
    unattributed: unattributed(money, plain),
    howCounted: howCounted(plain),
  };
}
