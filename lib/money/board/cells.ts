// One board row per seat: the three columns as cells, each from its own channel and never added to another (decision 053).
// A channel that could not be read is could_not_check with its reason, never none or $0 (rule 5). Pure.
import type { MemberMoney } from "@/lib/money/committee-money";
import type { FecDisbursement, FecReceipt } from "@/lib/sources/fec";
import type { LobbyistGift, Unchecked } from "@/lib/money/channels";
import type { BoardCell, BoardRow, BoardSourceRow, PacCell } from "@/lib/openui/committee-board-schema";
import { uncheckedNote } from "./words";

/** The person's answer to the PAC question: null not yet, false no, true yes. */
export type PacAnswer = boolean | null;

/** A counted row's own address: the data layer counts only rows that have one, so a missing one is a broken contract. */
const own = (url: string | null, ref: string): string => {
  if (url === null) throw new Error(`committee board: counted row ${ref} has no filing address`);
  return url;
};

export const fecRow = (x: FecReceipt): BoardSourceRow =>
  ({ ref: `fec:${x.sub_id}`, url: own(x.pdf_url, x.sub_id), amountUsd: x.amount, date: x.date, label: x.committee_name ?? x.committee_id });

export const disbursementRow = (x: FecDisbursement, label = x.recipient_name ?? x.recipient_committee_id ?? x.committee_id): BoardSourceRow =>
  ({ ref: `fec:${x.sub_id}`, url: own(x.pdf_url, x.sub_id), amountUsd: x.amount, date: x.date, label });

/** "payee X" when the form names a payee; otherwise "honoree X" (never call the honoree the payee); else "payee not given". */
const recipientOnForm = (x: LobbyistGift): string =>
  x.payee_name?.trim() ? `payee ${x.payee_name}` : x.honoree_name?.trim() ? `honoree ${x.honoree_name}` : "payee not given";

export const lobbyistRow = (x: LobbyistGift): BoardSourceRow => ({
  ref: `lda:${x.filing_uuid}`, url: own(x.filing_document_url, x.filing_uuid), amountUsd: x.amount, date: x.date,
  label: `${x.lobbyist.name}, ${recipientOnForm(x)}`,
});

export const unchecked = (u: Unchecked<unknown>, plain: boolean) =>
  ({ kind: "could_not_check" as const, reason: u.reason, note: uncheckedNote(u.reason, u.detail, plain) });

/** A checked channel: none only when nothing at all came back; otherwise its own sum, rows and unlinked count. */
export function checkedCell(total: number, rows: readonly BoardSourceRow[], unlinkedRows: number, partial: boolean | undefined): BoardCell {
  const mark = partial ? { partial: true as const } : {};
  if (rows.length === 0 && unlinkedRows === 0) return { kind: "none", ...mark };
  return { kind: "figure", amountUsd: total, rowCount: rows.length, sourceRefs: [...rows], unlinkedRows, ...mark };
}

const SPONSORED = "committee sponsored by this member";

function pacFigure(m: MemberMoney, ch: Extract<MemberMoney["pac"], { status: "checked" }>): PacCell {
  const byId = new Map(m.committees.map((c) => [c.committee_id, c]));
  const recipient = (x: FecDisbursement) => {
    const c = x.recipient_committee_id === null ? undefined : byId.get(x.recipient_committee_id);
    return { committeeId: x.recipient_committee_id ?? "", name: c?.name ?? x.recipient_name ?? x.recipient_committee_id ?? "", sponsoredByMember: c?.link === "sponsor" };
  };
  const rows = ch.rows.map((x) => {
    const r = recipient(x);
    return disbursementRow(x, r.sponsoredByMember ? `${r.name} (${SPONSORED})` : r.name);
  });
  const cell = checkedCell(ch.total, rows, ch.unlinked.count, ch.partial);
  if (cell.kind !== "figure") return cell;
  const recipients = [...new Map(ch.rows.map((x) => [x.recipient_committee_id, recipient(x)])).values()];
  return { ...cell, recipients };
}

function pacCell(m: MemberMoney, answer: PacAnswer, plain: boolean): PacCell {
  if (answer === null) return { kind: "waiting_for_confirmation" };
  if (answer === false) return { kind: "not_confirmed" };
  const ch = m.pac;
  if (ch.status === "not_asked") throw new Error("committee board: the PAC was confirmed but its report was not read");
  return ch.status === "could_not_check" ? unchecked(ch, plain) : pacFigure(m, ch);
}

function viaJoint(m: MemberMoney, plain: boolean): BoardRow["viaJoint"] {
  const ch = m.viaJoint;
  if (ch.status === "could_not_check") return { cell: unchecked(ch, plain), committees: [] };
  const rows = ch.committees.flatMap((c) => c.rows.map(fecRow));
  const unlinked = ch.committees.reduce((n, c) => n + c.unlinked.count, 0);
  return {
    cell: checkedCell(ch.total, rows, unlinked, ch.partial),
    committees: ch.committees.map((c) => ({ committeeId: c.committee_id, name: c.name, amountUsd: c.total, rowCount: c.rows.length })),
  };
}

export function boardRow(m: MemberMoney, answer: PacAnswer, plain: boolean): BoardRow {
  const e = m.employees;
  const l = m.lobbyists;
  return {
    bioguideId: m.bioguide,
    name: m.name,
    party: m.party,
    state: m.state,
    title: m.title,
    employees: e.status === "could_not_check" ? unchecked(e, plain) : checkedCell(e.total, e.rows.map(fecRow), e.unlinked.count, e.partial),
    viaJoint: viaJoint(m, plain),
    pac: pacCell(m, answer, plain),
    lobbyists: l.status === "could_not_check" ? unchecked(l, plain) : checkedCell(l.total, l.rows.map(lobbyistRow), l.unlinked.count, l.partial),
  };
}

/** Alphabetical by the roster's last name, then full name, then id: never by dollars. */
const lastOf = (m: MemberMoney): string => m.lastName ?? m.name.split(" ").at(-1) ?? m.name;
export const alphabetical = (ms: readonly MemberMoney[]): MemberMoney[] =>
  [...ms].sort((a, b) => lastOf(a).localeCompare(lastOf(b)) || a.name.localeCompare(b.name) || a.bioguide.localeCompare(b.bioguide));
