// The channel shapes of a committee-money answer and the pure functions that build them from rows already read (decision 053).
// Nothing here reads a source or adds one channel to another. Records and dates only (rule 4). Server-only.
import type { FecDisbursement, FecReceipt } from "@/lib/sources/fec";
import type { LdaContributionItem } from "@/lib/sources/lda";
import type { Legislator } from "@/lib/sources/legislators";

/** A channel the source answered: `total` is the sum of `rows` and nothing else. `partial`: the read was cut short. */
export type Checked<R> = { status: "checked"; total: number; rows: readonly R[]; partial?: true };
/** The source could not be read, or nothing could be asked of it (rule 5): no figure, only the rows read before it stopped.
 *  `reason` is a code where one is fixed (no_candidate_id, not_in_legislators); `detail` says it in words. */
export type Unchecked<R> = { status: "could_not_check"; reason: string; detail?: string; rowsRead: readonly R[] };
/** Rows set apart inside a channel, with their own sum, never added to the channel's total. */
export type Apart<R> = { total: number; rows: readonly R[] };
/** Rows with no filing link: returned so nothing is hidden, counted nowhere (rule 1: every counted row opens its filing). */
export type Unlinked<R> = { count: number; rows: readonly R[] };

/** `memo`: memo lines (memo code X), mostly the share of a joint fundraising committee's transfer that the receiving committee
 *  itemizes to each giver. A different kind of record from a gift: its own sum, never added to `total`. */
export type FecChannel = (Checked<FecReceipt> & { memo: Apart<FecReceipt>; unlinked: Unlinked<FecReceipt> }) | Unchecked<FecReceipt>;

/** Reasons a seat is unchecked that are facts of the roster snapshot, not a source that failed: reading again changes nothing. */
export const ROSTER_GAPS: ReadonlySet<string> = new Set(["not_in_legislators", "no_candidate_id"]);

export const PAC_LABEL = "as the PAC filed it";
/** Wording for the block of joint committees FEC files under no candidate (decision 056). Later screens use these strings as they are. */
export const UNATTRIBUTED_LABEL = "Gifts to joint committees FEC links to no member";
export const UNATTRIBUTED_NOTE = "FEC files these committees under no candidate, so they are not counted for any senator.";
/** One Schedule A row as filed: amount, date, FEC sub_id and its own filing image address (`pdf_url`) when the record carries one. */
export type FecReceiptRef = FecReceipt;
/** A joint committee FEC files under no candidate, with the employer gifts on its own reports. Never a member's, never in a total
 *  of theirs; carries no member's name, party or state. */
export type UnattributedCommittee = {
  committeeId: string;
  /** The committee's own name as FEC files it. */
  committeeName: string;
  /** FEC's designation: "J" (joint fundraising). */
  designation: string;
  amountUsd: number;
  rowCount: number;
  rows: readonly FecReceiptRef[];
  /** Rows with no filing link: returned so nothing is hidden, in neither `amountUsd` nor `rowCount`. */
  unlinked: Unlinked<FecReceipt>;
};
/** The block's own sum and rows only; `total` adds committees to one another, never to any member or channel. */
export type UnattributedBlock = Checked<UnattributedCommittee> | Unchecked<UnattributedCommittee>;
/** The PAC's gifts read from the PAC's own Schedule B, matched to the member by the recipient committee id the PAC filed.
 *  `receivedSideTotal`: the same PAC's gifts as the member's committees filed them (their Schedule A), a cross-check with its own
 *  figure, never added; null when that side could not be read; `receivedSidePartial` when that read was cut short. */
export type PacChannel =
  | (Checked<FecDisbursement> & { label: typeof PAC_LABEL; memo: Apart<FecDisbursement>; unlinked: Unlinked<FecDisbursement>; receivedSideTotal: number | null; receivedSidePartial?: true })
  | Unchecked<FecDisbursement>
  | { status: "not_asked"; reason: string };

/** Gifts to one joint fundraising committee, read on that committee's own reports by its FEC id. */
export type JointCommittee = Apart<FecReceipt> & {
  committee_id: string;
  /** The joint committee's name as the transfer line on the member's report files it. */
  name: string;
  label: "via joint committee" | "shared joint committee";
  /** Bioguide ids of the members whose own committees received transfers from it, in this read. */
  transfersTo: readonly string[];
  memo: Apart<FecReceipt>;
  unlinked: Unlinked<FecReceipt>;
  partial?: true;
};
/** Employee gifts that reached a member through joint fundraising committees that transferred only to that member's committee.
 *  `shared`: joint committees that transferred to more than one member; listed by id, summed only at the committee level. */
export type JointChannel =
  | { status: "checked"; label: "via joint committee"; total: number; committees: readonly JointCommittee[]; shared: readonly { committee_id: string; name: string }[]; partial?: true }
  | Unchecked<FecReceipt>;

/** How a gift line is tied to a member. name_on_form: a name written on the form equals the member's committee name or the
 *  member's own name (a name match across two sources, so the map draws it dashed: rule 3). near: only the last name is there. */
export type RecipientTier =
  | { tier: "name_on_form"; by: "exact_committee_name" | "honoree_name" }
  | { tier: "near"; why: string }
  | { tier: "none" };

export type LobbyistGift = LdaContributionItem & { tier: "name_on_form" | "near"; by?: "exact_committee_name" | "honoree_name"; why?: string;
  /** The gift's date is on or after the first day of the first quarter the company's forms name this lobbyist; null without a date. */
  onOrAfterFirstNamed: boolean | null };

export const LOBBYIST_RULE =
  "Counted: FECA contributions (lda.gov type feca) whose recipient names are on the form, dated on or after the first day of the first " +
  "quarter in which the company's LD-2 forms name the lobbyist, by lobbyist id. Earlier or undated gifts are in before_named, other " +
  "item types in otherItems, gifts on a report with no link in unlinked; none of them is added.";

export type UnreadLobbyist = { id: number; name: string; reason: string };

export type LobbyistChannel =
  | (Checked<LobbyistGift> & {
      rule: string;
      before_named: Apart<LobbyistGift>;
      /** Items of other types (honorary, meeting, library, inaugural), by lda.gov's own name for the type, each with its own sum. */
      otherItems: readonly (Apart<LobbyistGift> & { type: string })[];
      near: readonly LobbyistGift[];
      unlinked: Unlinked<LobbyistGift>;
      named: readonly { id: number; name: string }[];
      /** Lobbyists on the company's forms whose LD-203 reports could not be read: what they gave is unknown. */
      unreadLobbyists: readonly UnreadLobbyist[];
    })
  | Unchecked<LobbyistGift>;

/** Upper case, punctuation as spaces: the only normalising a name gets before an equality test. */
const plain = (s: string | null | undefined): string => (s ?? "").toUpperCase().replace(/[^\p{L}\d]+/gu, " ").trim();
/** Titles a form puts before a name ("U.S. Senator", "The Honorable"), taken off the front only. A fixed list, nothing fuzzy. */
const TITLE_WORDS = new Set(["THE", "HONORABLE", "HON", "U", "S", "US", "SENATOR", "SEN"]);
const withoutTitles = (s: string): string => {
  const w = s.split(" ");
  while (w.length > 1 && TITLE_WORDS.has(w[0]!)) w.shift();
  return w.join(" ");
};
/** A party-and-state tag at the end of a name, "(R-IN)", is not part of the name. */
const PARTY_TAG = /\s*\([A-Z]{1,3}\s*-\s*[A-Z]{2}\)\s*$/i;
const hasWords = (text: string, words: string): boolean => words !== "" && ` ${text} `.includes(` ${words} `);

/** The names the members list gives this person: the official name, first and last, nickname and last. */
const ownNames = (l: Legislator): string[] =>
  [...new Set([l.name, l.first && l.last ? `${l.first} ${l.last}` : "", l.nickname && l.last ? `${l.nickname} ${l.last}` : ""].map(plain).filter((x) => x !== ""))];

export function recipientTier(item: Pick<LdaContributionItem, "payee_name" | "honoree_name">, who: { committeeNames: readonly string[]; legislator: Legislator }): RecipientTier {
  const payee = plain(item.payee_name);
  const honoree = withoutTitles(plain((item.honoree_name ?? "").replace(PARTY_TAG, "")));
  if (payee !== "" && who.committeeNames.some((n) => plain(n) === payee)) return { tier: "name_on_form", by: "exact_committee_name" };
  if (honoree !== "" && ownNames(who.legislator).includes(honoree)) return { tier: "name_on_form", by: "honoree_name" };
  const last = plain(who.legislator.last ?? who.legislator.name.split(" ").at(-1));
  for (const [field, text] of [["payee", payee], ["honoree", plain(item.honoree_name)]] as const) {
    if (hasWords(text, last)) return { tier: "near", why: `the form's ${field} "${text}" has the last name ${last}, nothing more` };
  }
  return { tier: "none" };
}

const cents = (n: number): number => Math.round(n * 100) / 100;
export const sum = (rows: readonly { amount: number }[]): number => cents(rows.reduce((s, r) => s + r.amount, 0));
export const apart = <R extends { amount: number }>(rows: readonly R[]): Apart<R> => ({ total: sum(rows), rows });
export const unchecked = <R>(reason: string, rowsRead: readonly R[] = [], detail?: string): Unchecked<R> =>
  ({ status: "could_not_check", reason, ...(detail ? { detail } : {}), rowsRead });
const partialMark = (partial: boolean) => (partial ? { partial: true as const } : {});

/** FEC rows split three ways: no filing link (unlinked), memo lines (apart), and the rest (counted). */
function splitFec<R extends { amount: number; memo_code: string | null; pdf_url: string | null }>(rows: readonly R[]) {
  const linked = rows.filter((r) => r.pdf_url !== null);
  return {
    counted: linked.filter((r) => r.memo_code !== "X"),
    memo: apart(linked.filter((r) => r.memo_code === "X")),
    unlinked: { count: rows.length - linked.length, rows: rows.filter((r) => r.pdf_url === null) },
  };
}

export function fecChannel(rows: readonly FecReceipt[], partial: boolean): FecChannel {
  const { counted, memo, unlinked } = splitFec(rows);
  return { status: "checked", total: sum(counted), rows: counted, memo, unlinked, ...partialMark(partial) };
}

export function pacChannel(rows: readonly FecDisbursement[], partial: boolean, receivedSideTotal: number | null, receivedSidePartial = false): PacChannel {
  const { counted, memo, unlinked } = splitFec(rows);
  const cut = receivedSidePartial && receivedSideTotal !== null ? { receivedSidePartial: true as const } : {};
  return { status: "checked", label: PAC_LABEL, total: sum(counted), rows: counted, memo, unlinked, receivedSideTotal, ...cut, ...partialMark(partial) };
}

export function jointCommittee(c: { committee_id: string; name: string; transfersTo: readonly string[] }, rows: readonly FecReceipt[], partial: boolean): JointCommittee {
  const { counted, memo, unlinked } = splitFec(rows);
  const label = c.transfersTo.length > 1 ? "shared joint committee" : "via joint committee";
  return { ...c, label, total: sum(counted), rows: counted, memo, unlinked, ...partialMark(partial) };
}

/** The J committees FEC files under no candidate, from rows already read and filtered; a committee in `exclude` is left out (it is a
 *  member's own, one already shown as a joint committee, or the company's PAC). */
export function unattributedBlock(rows: readonly FecReceipt[], exclude: ReadonlySet<string>, partial: boolean): Checked<UnattributedCommittee> {
  const by = new Map<string, FecReceipt[]>();
  for (const r of rows) if (!exclude.has(r.committee_id)) by.set(r.committee_id, [...(by.get(r.committee_id) ?? []), r]);
  const committees = [...by].map(([committeeId, rs]): UnattributedCommittee => {
    const { counted, unlinked } = splitFec(rs);
    return { committeeId, committeeName: rs[0]!.committee_name ?? committeeId, designation: rs[0]!.committee_designation ?? "J", amountUsd: sum(counted), rowCount: counted.length, rows: counted, unlinked };
  }).sort((a, b) => a.committeeName.localeCompare(b.committeeName));
  return { status: "checked", total: sum(committees.map((c) => ({ amount: c.amountUsd }))), rows: committees, ...partialMark(partial) };
}

/** A lobbyist's gift with the first day of the first quarter the company's forms name that lobbyist. */
export type DatedItem = LdaContributionItem & { lobbyistFirstNamedOn: string };

/** Sorts one member's tied gifts into the channel's places; only linked FECA gifts on or after the first-named quarter count. */
export function lobbyistChannel(
  gifts: readonly (DatedItem & { tier: RecipientTier })[],
  unreadLobbyists: readonly UnreadLobbyist[],
  partial: boolean,
): LobbyistChannel {
  const rows: LobbyistGift[] = [];
  const before: LobbyistGift[] = [];
  const near: LobbyistGift[] = [];
  const unlinked: LobbyistGift[] = [];
  const other = new Map<string, LobbyistGift[]>();
  for (const { lobbyistFirstNamedOn, tier, ...it } of gifts) {
    if (tier.tier === "none") continue;
    const onOrAfterFirstNamed = it.date === null ? null : it.date >= lobbyistFirstNamedOn;
    if (tier.tier === "near") {
      near.push({ ...it, tier: "near", why: tier.why, onOrAfterFirstNamed });
      continue;
    }
    const g: LobbyistGift = { ...it, tier: "name_on_form", by: tier.by, onOrAfterFirstNamed };
    if (it.filing_document_url === null) unlinked.push(g);
    else if (it.contribution_type !== "feca") {
      const type = it.contribution_type_display ?? it.contribution_type ?? "type not given";
      other.set(type, [...(other.get(type) ?? []), g]);
    } else if (onOrAfterFirstNamed === true) rows.push(g);
    else before.push(g);
  }
  return {
    status: "checked", total: sum(rows), rows, rule: LOBBYIST_RULE,
    before_named: apart(before),
    otherItems: [...other].sort(([a], [b]) => a.localeCompare(b)).map(([type, r]) => ({ type, ...apart(r) })),
    near,
    unlinked: { count: unlinked.length, rows: unlinked },
    named: [...new Map(rows.map((r) => [r.lobbyist.id, { id: r.lobbyist.id, name: r.lobbyist.name }])).values()],
    unreadLobbyists,
    ...partialMark(partial || unreadLobbyists.length > 0),
  };
}
