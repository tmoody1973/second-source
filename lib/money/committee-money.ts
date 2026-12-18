// Which members of one Senate committee appear in money records tied to one company (decision 053). Three channels, read
// from three kinds of record and returned apart; nothing here adds them together:
//   employees: FEC Schedule A gifts to a member's own committees from individuals who list the company as employer;
//   pac:       the company PAC's gifts as the receiving committee filed them;
//   lobbyists: LD-203 lines filed by lobbyists whose lda.gov id is on the company's LD-2 forms.
// Records and dates only (rule 4): a row says what its filing says, never why. Server-only.
import { committeeMembers, committeeName, ROSTER_AS_OF } from "@/lib/member/roster";
import {
  getCandidateCommittees as fecCommittees,
  getContributionsFrom as fecFrom,
  getEmployerGifts as fecEmployer,
  type EmployerGifts,
  type FecCandidateCommittee,
  type FecReceipt,
} from "@/lib/sources/fec";
import {
  getContributionsByLobbyist as ldaByLobbyist,
  inBatches,
  lobbyistsOnClientForms as ldaLobbyists,
  type ClientForms,
  type ClientLobbyist,
  type LdaContributionItem,
  type NearClient,
} from "@/lib/sources/lda";
import { byBioguide, load, type Legislator } from "@/lib/sources/legislators";
import type { SourceResult } from "@/lib/sources/result";

export type MoneyDeps = {
  members: (code: string) => { bioguide: string; title: string | null }[];
  legislator: (bioguide: string) => Promise<Legislator | null>;
  today: () => string;
  getCandidateCommittees: (ids: readonly string[], cycle: number) => Promise<SourceResult<FecCandidateCommittee>>;
  getEmployerGifts: (q: { committeeIds: readonly string[]; employers: readonly string[]; twoYearPeriods: readonly number[]; minDate?: string }) => Promise<EmployerGifts>;
  getContributionsFrom: (q: { committeeId: string; twoYearPeriod: number }) => Promise<SourceResult<FecReceipt>>;
  lobbyistsOnClientForms: (q: { search: string; companyNames: readonly string[] }, years: readonly number[]) => Promise<ClientForms>;
  getContributionsByLobbyist: (id: number, years: readonly number[]) => Promise<SourceResult<LdaContributionItem>>;
};

const DEFAULTS: MoneyDeps = {
  members: committeeMembers,
  legislator: async (id) => (await load(), byBioguide(id)),
  today: () => new Date().toISOString().slice(0, 10),
  getCandidateCommittees: (ids, cycle) => fecCommittees(ids, cycle),
  getEmployerGifts: (q) => fecEmployer(q),
  getContributionsFrom: (q) => fecFrom(q),
  lobbyistsOnClientForms: (q, y) => ldaLobbyists(q, y),
  getContributionsByLobbyist: (id, y) => ldaByLobbyist(id, y),
};

/** Lobbyist reports read at once: lda.gov's 120 a minute is kept by the shared limiter (lib/sources/http.ts). */
const LOBBYIST_CONCURRENCY = 4;

/** A channel the source answered: `total` is the sum of `rows` and nothing else. `partial`: a page cap cut the read short. */
export type Checked<R> = { status: "checked"; total: number; rows: readonly R[]; partial?: true };
/** The source could not be read (rule 5): no figure, only the rows that were read before it stopped. */
export type Unchecked<R> = { status: "could_not_check"; reason: string; rowsRead: readonly R[] };

/** `memo`: memo lines (memo code X) on the member's committees, mostly the share of a joint fundraising committee's transfer
 *  that the receiving committee itemizes to each giver. A different kind of record from a gift: its own sum, never added to
 *  `total`. When the joint committee is itself one of the member's committees, the gift to it is already in `rows`. */
export type FecChannel = (Checked<FecReceipt> & { memo: { total: number; rows: readonly FecReceipt[] } }) | Unchecked<FecReceipt>;

/** How a gift line is tied to a member. name_on_form: a name written on the form equals the member's committee name or the
 *  member's own name (a name match across two sources, so the map draws it dashed: rule 3). near: only the last name is there. */
export type RecipientTier =
  | { tier: "name_on_form"; by: "exact_committee_name" | "honoree_name" }
  | { tier: "near"; why: string }
  | { tier: "none" };

export type LobbyistGift = LdaContributionItem & { tier: "name_on_form" | "near"; by?: "exact_committee_name" | "honoree_name"; why?: string;
  /** The gift's date is on or after the first day of the first quarter the company's forms name this lobbyist; null without a date. */
  onOrAfterFirstNamed: boolean | null };

export type LobbyistChannel =
  | (Checked<LobbyistGift> & { near: readonly LobbyistGift[]; named: readonly { id: number; name: string }[] })
  | Unchecked<LobbyistGift>;

export type MemberMoney = {
  bioguide: string;
  name: string;
  party: string | null;
  state: string | null;
  /** The roster's title on this committee ("Chairman"), if any. */
  title: string | null;
  fecCandidateIds: readonly string[];
  /** The member's committees active in the period, by FEC's candidate ids: a shared identifier. */
  committees: readonly FecCandidateCommittee[];
  employees: FecChannel;
  pac: FecChannel | { status: "not_asked"; reason: string };
  lobbyists: LobbyistChannel;
};

/** `clientName`: what lda.gov's client search is asked (it matches by substring). `clientNames`: the company's names as its LD-2
 *  client records are written; a client record counts only when its name is one of these, exactly or by family (rule 3).
 *  Defaults to [clientName]. */
export type Company = { clientName: string; clientNames?: readonly string[]; employerSpellings: readonly string[]; pacCommitteeId?: string };

export type CommitteeMoney = {
  committee: { code: string; name: string | null };
  rosterAsOf: string;
  seats: { count: number; note: string };
  company: Company;
  since: string;
  twoYearPeriods: readonly number[];
  ldaYears: readonly number[];
  /** Every employer string on the employee rows, as filed, with its row count. */
  employersAsFiled: readonly { employer: string; rows: number }[];
  lobbyistsNamed: readonly ClientLobbyist[];
  /** Client records lda.gov's substring search returned whose name is not the company's: their lobbyists are in no total. */
  nearClients: readonly NearClient[];
  /** LD-203 lines since `since` that no member's names are on: counted, not listed. */
  lobbyistGiftsElsewhere: number;
  members: readonly MemberMoney[];
};

export type CommitteeMoneyQuery = {
  committeeCode: string;
  company: Company;
  /** YYYY-MM-DD: the earliest gift date read. */
  since: string;
};

/** FEC's two-year periods (named by their even year) from `since` to `today`. */
export function twoYearPeriodsSince(since: string, today: string): number[] {
  const period = (y: number) => y + (y % 2);
  const out: number[] = [];
  for (let p = period(Number(since.slice(0, 4))); p <= period(Number(today.slice(0, 4))); p += 2) out.push(p);
  return out;
}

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
const sum = (rows: readonly { amount: number }[]): number => cents(rows.reduce((s, r) => s + r.amount, 0));
const dated = (since: string) => (r: { date: string | null }) => r.date === null || r.date >= since;

/** A member's FEC rows as a channel: the gifts counted, memo lines (a joint committee's transfer explained) listed apart. */
function fecChannel(rows: readonly FecReceipt[], partial: boolean): FecChannel {
  const counted = rows.filter((r) => r.memo_code !== "X");
  const memo = rows.filter((r) => r.memo_code === "X");
  return { status: "checked", total: sum(counted), rows: counted, memo: { total: sum(memo), rows: memo }, ...(partial ? { partial: true as const } : {}) };
}

const unchecked = <R>(reason: string, rowsRead: readonly R[] = []): Unchecked<R> => ({ status: "could_not_check", reason, rowsRead });

export async function committeeMoney(q: CommitteeMoneyQuery, over: Partial<MoneyDeps> = {}): Promise<CommitteeMoney> {
  const d: MoneyDeps = { ...DEFAULTS, ...over };
  const seats = d.members(q.committeeCode);
  const people = await Promise.all(seats.map(async (s) => ({ seat: s, l: await d.legislator(s.bioguide) })));
  const today = d.today();
  const periods = twoYearPeriodsSince(q.since, today);
  const ldaYears = Array.from({ length: Number(today.slice(0, 4)) - Number(q.since.slice(0, 4)) + 1 }, (_, i) => Number(q.since.slice(0, 4)) + i);
  const allCandidateIds = [...new Set(people.flatMap((p) => p.l?.fec ?? []))];

  // 1. Each member's committees, by FEC candidate id (a shared identifier), per period.
  const comms = new Map<string, FecCandidateCommittee>();
  let committeesRead: string | null = null; // null: read; otherwise why not
  for (const cycle of periods) {
    if (allCandidateIds.length === 0) break;
    const r = await d.getCandidateCommittees(allCandidateIds, cycle);
    if (r.status === "could_not_check") {
      committeesRead = `the FEC's list of the members' committees could not be read (${r.reason})`;
      break;
    }
    if (r.status === "ok") for (const c of r.rows) comms.set(c.committee_id, c);
  }
  const committeesOf = (l: Legislator | null) => (l ? [...comms.values()].filter((c) => c.candidate_ids.some((id) => l.fec.includes(id))) : []);

  // 2. Employee gifts, all members' committees at once (batched by 10 in the source).
  const allIds = [...comms.keys()];
  const gifts: EmployerGifts | null =
    committeesRead === null && allIds.length > 0
      ? await d.getEmployerGifts({ committeeIds: allIds, employers: q.company.employerSpellings, twoYearPeriods: periods, minDate: q.since })
      : null;
  const failedIds = new Map(gifts?.unchecked.flatMap((u) => u.committeeIds.map((id) => [id, u.reason.reason] as const)) ?? []);

  // 3. The company PAC's gifts, as the receiving committees filed them.
  const pacRows: FecReceipt[] = [];
  let pacRead: string | null = null;
  let pacPartial = false;
  if (q.company.pacCommitteeId && committeesRead === null) {
    for (const twoYearPeriod of periods) {
      const r = await d.getContributionsFrom({ committeeId: q.company.pacCommitteeId, twoYearPeriod });
      if (r.status === "could_not_check") {
        pacRead = `the FEC's records of the PAC's gifts could not be read (${r.reason})`;
        break;
      }
      if (r.status === "ok") {
        pacRows.push(...r.rows.filter(dated(q.since)));
        pacPartial ||= Boolean(r.truncated);
      }
    }
  }

  // 4. Lobbyists on the company's LD-2 forms, and their own LD-203 lines.
  let lobbyRead: string | null = committeesRead;
  let named: readonly ClientLobbyist[] = [];
  const items: (LdaContributionItem & { lobbyistFirstNamedOn: string })[] = [];
  let lobbyPartial = false;
  const forms = await d.lobbyistsOnClientForms({ search: q.company.clientName, companyNames: q.company.clientNames ?? [q.company.clientName] }, ldaYears);
  if (forms.status === "could_not_check") lobbyRead ??= `lda.gov's lobbying forms could not be read (${forms.reason})`;
  else if (forms.status === "ok") {
    named = forms.rows;
    lobbyPartial = Boolean(forms.truncated);
    const reports = await inBatches(named, LOBBYIST_CONCURRENCY, async (l) => ({ l, r: await d.getContributionsByLobbyist(l.id, ldaYears) }));
    const unread = reports.filter((x) => x.r.status === "could_not_check").map((x) => x.l.id);
    if (unread.length > 0) lobbyRead ??= `lda.gov did not answer for ${unread.length} of ${named.length} lobbyists' reports (ids ${unread.join(", ")})`;
    for (const { l, r } of reports) {
      if (r.status !== "ok") continue;
      lobbyPartial ||= Boolean(r.truncated);
      items.push(...r.rows.filter(dated(q.since)).map((x) => ({ ...x, lobbyistFirstNamedOn: l.firstNamedOn })));
    }
  }

  const tied = new Set<number>(); // indexes into items: lines some member's names are on
  const members: MemberMoney[] = people.map(({ seat, l }) => {
    const mine = committeesOf(l);
    const ids = new Set(mine.map((c) => c.committee_id));
    const base = {
      bioguide: seat.bioguide,
      name: l?.name ?? seat.bioguide,
      party: l?.party ?? null,
      state: l?.state ?? null,
      title: seat.title,
      fecCandidateIds: l?.fec ?? [],
      committees: mine,
    };
    const myGifts = (gifts?.rows ?? []).filter((r) => ids.has(r.committee_id));
    const failedHere = [...ids].filter((id) => failedIds.has(id));
    const employees: FecChannel =
      committeesRead !== null ? unchecked(committeesRead)
      : failedHere.length > 0 ? unchecked(`the FEC did not answer for ${failedHere.join(", ")} (${failedIds.get(failedHere[0]!)})`, myGifts)
      : fecChannel(myGifts, [...ids].some((id) => gifts?.truncated.includes(id)));
    const myPac = pacRows.filter((r) => ids.has(r.committee_id));
    const pac: MemberMoney["pac"] =
      !q.company.pacCommitteeId ? { status: "not_asked", reason: "no PAC committee id was given for the company" }
      : committeesRead !== null ? unchecked(committeesRead)
      : pacRead !== null ? unchecked(pacRead)
      : fecChannel(myPac, pacPartial);

    const who = { committeeNames: mine.map((c) => c.name), legislator: l ?? { bioguide: seat.bioguide, fec: [], name: seat.bioguide, party: "", state: "", chamber: "sen" as const, appointed: false } };
    const rows: LobbyistGift[] = [];
    const near: LobbyistGift[] = [];
    items.forEach(({ lobbyistFirstNamedOn, ...it }, i) => {
      const t = recipientTier(it, who);
      if (t.tier === "none") return;
      tied.add(i);
      const onOrAfterFirstNamed = it.date === null ? null : it.date >= lobbyistFirstNamedOn;
      if (t.tier === "name_on_form") rows.push({ ...it, tier: "name_on_form", by: t.by, onOrAfterFirstNamed });
      else near.push({ ...it, tier: "near", why: t.why, onOrAfterFirstNamed });
    });
    const lobbyists: LobbyistChannel =
      lobbyRead !== null || !l ? unchecked(lobbyRead ?? "the member is not in the members list", [...rows, ...near])
      : {
          status: "checked", total: sum(rows), rows, near,
          named: [...new Map(rows.map((r) => [r.lobbyist.id, { id: r.lobbyist.id, name: r.lobbyist.name }])).values()],
          ...(lobbyPartial ? { partial: true as const } : {}),
        };
    return { ...base, employees, pac, lobbyists };
  });

  return {
    committee: { code: q.committeeCode, name: committeeName(q.committeeCode) },
    rosterAsOf: ROSTER_AS_OF,
    seats: {
      count: seats.length,
      note: `The members the congress-legislators snapshot of ${ROSTER_AS_OF} lists on this committee (${seats.length} seats). Not a record of who attended or spoke at any hearing.`,
    },
    company: q.company,
    since: q.since,
    twoYearPeriods: periods,
    ldaYears,
    employersAsFiled: gifts?.employersAsFiled ?? [],
    lobbyistsNamed: named,
    nearClients: forms.nearClients,
    lobbyistGiftsElsewhere: items.length - tied.size,
    members,
  };
}
