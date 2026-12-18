// The labelled blocks under the board's table, each never added to anything: shared joint committees, rows set apart, and
// "how this was counted" (the details section, closed by default). Pure.
import type { CommitteeMoney, MemberMoney } from "@/lib/money/committee-money";
import { UNATTRIBUTED_LABEL, UNATTRIBUTED_NOTE, type Apart, type LobbyistGift } from "@/lib/money/channels";
import type { FecReceipt } from "@/lib/sources/fec";
import type { ApartLine, BoardDetails, BoardSourceRow, SharedCommittee } from "@/lib/openui/committee-board-schema";
import { disbursementRow, fecRow, lobbyistRow, unchecked, type PacAnswer } from "./cells";
import { APART_NOTE, CROSS_CHECK_LABEL, howCounted, pick, SHARED_NOTE } from "./words";

type Column = ApartLine["column"];
const figureOf = (a: Apart<{ amount: number }>, rows: BoardSourceRow[]) => ({ amountUsd: a.total, rowCount: rows.length, sourceRefs: rows });

export function sharedBlock(money: CommitteeMoney, plain: boolean) {
  const committees = [...money.sharedJointCommittees]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c): SharedCommittee => ({
      committeeId: c.committee_id,
      name: c.name,
      membersTransferredTo: c.transfersTo.length,
      ...figureOf(c, c.rows.map(fecRow)),
      unlinkedRows: c.unlinked.count,
      ...(c.partial ? { partial: true as const } : {}),
      memo: c.memo.rows.length > 0 ? figureOf(c.memo, c.memo.rows.map(fecRow)) : null,
    }));
  return { label: "shared joint committee", note: pick(SHARED_NOTE, plain), committees };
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

function pacCrossCheck(ms: readonly MemberMoney[], answer: PacAnswer, plain: boolean): BoardDetails["pacCrossCheck"] {
  if (answer !== true) return null;
  const rows = ms.flatMap((m) => (m.pac.status === "checked" ? [{ bioguideId: m.bioguide, name: m.name, amountUsd: m.pac.receivedSideTotal }] : []));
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

export function detailsBlock(money: CommitteeMoney, ms: readonly MemberMoney[], answer: PacAnswer, plain: boolean): BoardDetails {
  const sharedUnlinked = money.sharedJointCommittees.filter((c) => c.unlinked.count > 0)
    .map((c): Unlinked => ({ bioguideId: null, name: c.name, column: "shared", count: c.unlinked.count, refs: c.unlinked.rows.map((x) => `fec:${x.sub_id}` as const) }));
  return {
    employersAsFiled: money.employersAsFiled.map((e) => ({ ...e })),
    nearClients: money.nearClients.map((c) => ({ id: c.id, name: c.name })),
    near: ms.flatMap(nearOf),
    unlinked: [...ms.flatMap((m) => unlinkedOf(m, answer)), ...sharedUnlinked],
    unreadLobbyists: unreadLobbyists(ms),
    giftsMatchingNoMember: money.lobbyistGiftsElsewhere,
    pacCrossCheck: pacCrossCheck(ms, answer, plain),
    unattributed: unattributed(money, plain),
    howCounted: howCounted(plain),
  };
}
