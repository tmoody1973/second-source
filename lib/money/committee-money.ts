// Which members of one Senate committee appear in money records tied to one company (decision 053). Four channels, read from
// different records and returned apart; nothing here adds them together:
//   employees: FEC Schedule A gifts to a member's own committees from individuals who list the company as employer;
//   viaJoint:  the same kind of gift to joint fundraising committees that transferred to the member's committee (by FEC id);
//   pac:       the company PAC's gifts as the PAC filed them (its Schedule B, by the recipient committee id);
//   lobbyists: LD-203 lines filed by lobbyists whose lda.gov id is on the company's LD-2 forms.
// Records and dates only (rule 4): a row says what its filing says, never why. Server-only.
import { committeeMembers, committeeName, ROSTER_AS_OF } from "@/lib/member/roster";
import {
  getCandidateCommittees as fecCommittees,
  getContributionsFrom as fecFrom,
  getDisbursements as fecDisbursements,
  getEmployerGifts as fecEmployer,
  getJointTransfers as fecJoint,
  getUnlinkedJointGifts as fecUnlinked,
  type BatchedRead,
  type EmployerGifts,
  type FecCandidateCommittee,
  type FecDisbursement,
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
import {
  fecChannel, jointCommittee, lobbyistChannel, pacChannel, recipientTier, sum, unattributedBlock, unchecked,
  type DatedItem, type FecChannel, type JointChannel, type JointCommittee, type LobbyistChannel, type PacChannel, type UnattributedBlock, type UnreadLobbyist,
} from "./channels";

export { recipientTier } from "./channels";
export type * from "./channels";

export type MoneyDeps = {
  members: (code: string) => { bioguide: string; title: string | null }[];
  legislator: (bioguide: string) => Promise<Legislator | null>;
  today: () => string;
  getCandidateCommittees: (ids: readonly string[], cycle: number) => Promise<SourceResult<FecCandidateCommittee>>;
  getEmployerGifts: (q: { committeeIds: readonly string[]; employers: readonly string[]; twoYearPeriods: readonly number[]; minDate?: string }) => Promise<EmployerGifts>;
  getJointTransfers: (q: { committeeIds: readonly string[]; twoYearPeriods: readonly number[]; minDate?: string }) => Promise<BatchedRead>;
  getDisbursements: (q: { committeeId: string; twoYearPeriod: number; minDate?: string }) => Promise<SourceResult<FecDisbursement>>;
  getContributionsFrom: (q: { committeeId: string; twoYearPeriod: number }) => Promise<SourceResult<FecReceipt>>;
  getUnlinkedJointGifts: (q: { employers: readonly string[]; twoYearPeriods: readonly number[]; minDate?: string }) => Promise<SourceResult<FecReceipt>>;
  lobbyistsOnClientForms: (q: { search: string; companyNames: readonly string[]; clientIds?: readonly number[] }, years: readonly number[]) => Promise<ClientForms>;
  getContributionsByLobbyist: (id: number, years: readonly number[]) => Promise<SourceResult<LdaContributionItem>>;
};

const DEFAULTS: MoneyDeps = {
  members: committeeMembers,
  legislator: async (id) => (await load(), byBioguide(id)),
  today: () => new Date().toISOString().slice(0, 10),
  getCandidateCommittees: (ids, cycle) => fecCommittees(ids, cycle),
  getEmployerGifts: (q) => fecEmployer(q),
  getJointTransfers: (q) => fecJoint(q),
  getDisbursements: (q) => fecDisbursements(q),
  getContributionsFrom: (q) => fecFrom(q),
  getUnlinkedJointGifts: (q) => fecUnlinked(q),
  lobbyistsOnClientForms: (q, y) => ldaLobbyists(q, y),
  getContributionsByLobbyist: (id, y) => ldaByLobbyist(id, y),
};

/** Lobbyist reports read at once: lda.gov's 120 a minute is kept by the shared limiter (lib/sources/http.ts). */
const LOBBYIST_CONCURRENCY = 4;

export type MemberMoney = {
  bioguide: string;
  name: string;
  /** The last name as congress-legislators writes it ("Cortez Masto"), for alphabetical order; null when the seat is not in it. */
  lastName: string | null;
  party: string | null;
  state: string | null;
  /** The roster's title on this committee ("Chairman"), if any. */
  title: string | null;
  fecCandidateIds: readonly string[];
  /** The member's committees active in the period, by FEC's candidate ids: a shared identifier. */
  committees: readonly FecCandidateCommittee[];
  employees: FecChannel;
  viaJoint: JointChannel;
  pac: PacChannel;
  lobbyists: LobbyistChannel;
};

/** `clientName`: what lda.gov's client search is asked (it matches by substring). `clientNames`: the company's names as its LD-2
 *  client records are written; a client record counts only when its name is one of these, exactly or by family (rule 3).
 *  Defaults to [clientName]. */
export type Company = { clientName: string; clientNames?: readonly string[]; employerSpellings: readonly string[]; pacCommitteeId?: string;
  /** lda.gov client ids a person confirmed are the company's (decision 067): counted whatever their name. */
  clientIds?: readonly number[] };

export type CommitteeMoney = {
  committee: { code: string; name: string | null };
  rosterAsOf: string;
  seats: { count: number; note: string };
  company: Company;
  since: string;
  twoYearPeriods: readonly number[];
  ldaYears: readonly number[];
  /** Every employer string on the employee rows (members' own and joint committees), as filed, with its row count. */
  employersAsFiled: readonly { employer: string; rows: number }[];
  lobbyistsNamed: readonly ClientLobbyist[];
  /** Client records lda.gov's substring search returned whose name is not the company's: their lobbyists are in no total. */
  nearClients: readonly NearClient[];
  /** LD-203 lines since `since` that no member's names are on: counted, not listed. */
  lobbyistGiftsElsewhere: number;
  /** Joint fundraising committees that transferred to more than one member: their own sums, never one member's. */
  sharedJointCommittees: readonly JointCommittee[];
  /** Joint committees FEC files under no candidate: shown apart, credited to no member and in no member's figure (decision 056). */
  unattributed: UnattributedBlock;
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

const dated = (since: string) => (r: { date: string | null }) => r.date === null || r.date >= since;

type Person = { seat: { bioguide: string; title: string | null }; l: Legislator | null };
type Ctx = { q: CommitteeMoneyQuery; d: MoneyDeps; periods: readonly number[]; ldaYears: readonly number[] };
type Jfcs = Map<string, { name: string; to: Set<string> }>;

/** Why nothing could be asked of FEC for this member (rule 5): never a checked zero. */
function fecGap(l: Legislator | null): { reason: string; detail: string } | null {
  if (!l) return { reason: "not_in_legislators", detail: "this seat's bioguide id is not in the congress-legislators snapshot, so no FEC candidate id is known and nothing was asked" };
  if (l.fec.length === 0) return { reason: "no_candidate_id", detail: "the congress-legislators snapshot lists no FEC candidate id for this member, so no FEC committee was asked" };
  return null;
}

// ---- Reads: each asks its sources once for the whole committee and says what it could not read. ----

/** Each member's committees, by FEC candidate id (a shared identifier), per period. `failure`: why the list is unknown. */
async function readCommittees({ d, periods }: Ctx, candidateIds: readonly string[]) {
  const comms = new Map<string, FecCandidateCommittee>();
  if (candidateIds.length === 0) return { comms, failure: null };
  for (const cycle of periods) {
    const r = await d.getCandidateCommittees(candidateIds, cycle);
    if (r.status === "could_not_check") return { comms, failure: `the FEC's list of the members' committees could not be read (${r.reason})` };
    if (r.status === "ok") for (const c of r.rows) if (!comms.has(c.committee_id)) comms.set(c.committee_id, c);
  }
  return { comms, failure: null };
}

/** Committee ids a batched read could not answer for, with the source's reason. */
const failedIn = (read: BatchedRead | null) => new Map(read?.unchecked.flatMap((u) => u.committeeIds.map((id) => [id, u.reason.reason] as const)) ?? []);

/** The PAC's own Schedule B (counted) and the receiving committees' Schedule A rows that carry the PAC's id (cross-check only). */
async function readPac({ q, d, periods }: Ctx, pacId: string) {
  const sent: FecDisbursement[] = [];
  const received: FecReceipt[] = [];
  let sentFailure: string | null = null;
  let receivedRead = true;
  let receivedPartial = false;
  let partial = false;
  for (const twoYearPeriod of periods) {
    const r = await d.getDisbursements({ committeeId: pacId, twoYearPeriod, minDate: q.since });
    if (r.status === "could_not_check") {
      sentFailure = `the FEC did not answer for the PAC's own report (${r.reason})`;
      break;
    }
    if (r.status === "ok") {
      sent.push(...r.rows.filter(dated(q.since)));
      partial ||= Boolean(r.truncated);
    }
  }
  for (const twoYearPeriod of periods) {
    const r = await d.getContributionsFrom({ committeeId: pacId, twoYearPeriod });
    if (r.status === "could_not_check") receivedRead = false;
    else if (r.status === "ok") {
      received.push(...r.rows.filter(dated(q.since)));
      receivedPartial ||= Boolean(r.truncated); // a page cap: a member with nothing in the part read is not "none"
    }
  }
  return { sent, sentFailure, partial, received: receivedRead ? received : null, receivedPartial };
}

/** Transfers from joint committees onto the members' principal committees, then the employer gifts on those joint committees'
 *  own reports. A joint committee already among the members' committees was read with them and is not read again. */
async function readJoint({ q, d, periods }: Ctx, comms: ReadonlyMap<string, FecCandidateCommittee>) {
  const jfcs: Jfcs = new Map(); // joint committee id -> its name as filed, the committee ids it transferred to
  const principal = [...comms.values()].filter((c) => c.designation === "P" || c.designation === "A").map((c) => c.committee_id);
  if (principal.length === 0) return { transfers: null, gifts: null, jfcs };
  const transfers = await d.getJointTransfers({ committeeIds: principal, twoYearPeriods: periods, minDate: q.since });
  for (const t of transfers.rows) {
    if (!t.contributor_id || comms.has(t.contributor_id)) continue;
    const j = jfcs.get(t.contributor_id) ?? { name: t.contributor_name ?? t.contributor_id, to: new Set<string>() };
    j.to.add(t.committee_id);
    jfcs.set(t.contributor_id, j);
  }
  const gifts = jfcs.size > 0
    ? await d.getEmployerGifts({ committeeIds: [...jfcs.keys()], employers: q.company.employerSpellings, twoYearPeriods: periods, minDate: q.since })
    : null;
  return { transfers, gifts, jfcs };
}

/** Employer gifts to J committees FEC files under no candidate. Committees already shown elsewhere are left out: a member's own
 *  (found by candidate id), the joint committees reached by transfers (via or shared), and the company's own PAC. */
async function readUnattributed({ q, d, periods }: Ctx, comms: ReadonlyMap<string, FecCandidateCommittee>, jointIds: Iterable<string>): Promise<UnattributedBlock> {
  const r = await d.getUnlinkedJointGifts({ employers: q.company.employerSpellings, twoYearPeriods: periods, minDate: q.since });
  if (r.status === "could_not_check") return unchecked(`the FEC did not answer for the joint committees filed under no candidate (${r.reason})`);
  const exclude = new Set([...comms.keys(), ...jointIds, ...(q.company.pacCommitteeId ? [q.company.pacCommitteeId] : [])]);
  return r.status === "none" ? unattributedBlock([], exclude, false) : unattributedBlock(r.rows.filter(dated(q.since)), exclude, Boolean(r.truncated));
}

/** The lobbyists on the company's LD-2 forms and their own LD-203 lines; a lobbyist whose reports went unread is listed. */
async function readLobbyists({ q, d, ldaYears }: Ctx) {
  const ids = q.company.clientIds?.length ? { clientIds: q.company.clientIds } : {};
  const forms = await d.lobbyistsOnClientForms({ search: q.company.clientName, companyNames: q.company.clientNames ?? [q.company.clientName], ...ids }, ldaYears);
  if (forms.status === "could_not_check") return { failure: `lda.gov's lobbying forms could not be read (${forms.reason})`, named: [], items: [], unread: [], partial: false, nearClients: forms.nearClients };
  const named = forms.status === "ok" ? forms.rows : [];
  const reports = await inBatches(named, LOBBYIST_CONCURRENCY, async (l) => ({ l, r: await d.getContributionsByLobbyist(l.id, ldaYears) }));
  const unread: UnreadLobbyist[] = [];
  const items: DatedItem[] = [];
  let partial = forms.status === "ok" && Boolean(forms.truncated);
  for (const { l, r } of reports) {
    if (r.status === "could_not_check") unread.push({ id: l.id, name: l.name, reason: r.reason });
    if (r.status !== "ok") continue;
    partial ||= Boolean(r.truncated);
    items.push(...r.rows.filter(dated(q.since)).map((x) => ({ ...x, lobbyistFirstNamedOn: l.firstNamedOn })));
  }
  return { failure: null, named, items, unread, partial, nearClients: forms.nearClients };
}

// ---- Per member: each channel from what was read. ----

type Reads = {
  committeesFailure: string | null;
  comms: ReadonlyMap<string, FecCandidateCommittee>;
  gifts: EmployerGifts | null;
  pac: Awaited<ReturnType<typeof readPac>> | null;
  joint: Awaited<ReturnType<typeof readJoint>>;
  jointCommittees: ReadonlyMap<string, JointCommittee>;
  lobby: Awaited<ReturnType<typeof readLobbyists>>;
};

function employeesFor(r: Reads, ids: ReadonlySet<string>): FecChannel {
  const failed = failedIn(r.gifts);
  const mine = (r.gifts?.rows ?? []).filter((x) => ids.has(x.committee_id));
  const failedHere = [...ids].filter((id) => failed.has(id));
  if (failedHere.length > 0) return unchecked(`the FEC did not answer for ${failedHere.join(", ")} (${failed.get(failedHere[0]!)})`, mine);
  return fecChannel(mine, [...ids].some((id) => r.gifts?.truncated.includes(id)));
}

function pacFor(pac: NonNullable<Reads["pac"]>, ids: ReadonlySet<string>): PacChannel {
  const mine = pac.sent.filter((x) => x.recipient_committee_id !== null && ids.has(x.recipient_committee_id));
  if (pac.sentFailure !== null) return unchecked(pac.sentFailure, mine);
  const received = pac.received === null ? null : sum(pac.received.filter((x) => ids.has(x.committee_id) && x.memo_code !== "X"));
  return pacChannel(mine, pac.partial, received, pac.receivedPartial);
}

function jointFor(r: Reads, ids: ReadonlySet<string>): JointChannel {
  const { transfers, gifts, jfcs } = r.joint;
  const failedTransfers = failedIn(transfers);
  const unreadHere = [...ids].filter((id) => failedTransfers.has(id));
  if (unreadHere.length > 0) return unchecked(`the FEC did not answer for the transfers onto ${unreadHere.join(", ")} (${failedTransfers.get(unreadHere[0]!)})`);
  const reached = [...jfcs].filter(([, j]) => [...j.to].some((c) => ids.has(c))).map(([id]) => r.jointCommittees.get(id)!);
  const failedGifts = failedIn(gifts);
  const unreadJfc = reached.filter((c) => failedGifts.has(c.committee_id)).map((c) => c.committee_id);
  if (unreadJfc.length > 0) return unchecked(`the FEC did not answer for joint committee ${unreadJfc.join(", ")} (${failedGifts.get(unreadJfc[0]!)})`);
  const own = reached.filter((c) => c.label === "via joint committee");
  const partial = [...ids].some((id) => transfers?.truncated.includes(id)) || own.some((c) => c.partial);
  return {
    status: "checked", label: "via joint committee", total: sum(own.map((c) => ({ amount: c.total }))), committees: own,
    shared: reached.filter((c) => c.label === "shared joint committee").map((c) => ({ committee_id: c.committee_id, name: c.name })),
    ...(partial ? { partial: true as const } : {}),
  };
}

function lobbyistsFor(r: Reads, who: { committeeNames: readonly string[]; legislator: Legislator }, tied: Set<number>): LobbyistChannel {
  if (r.lobby.failure !== null) return unchecked(r.lobby.failure);
  const gifts = r.lobby.items.map((it, i) => {
    const tier = recipientTier(it, who);
    if (tier.tier !== "none") tied.add(i);
    return { ...it, tier };
  });
  return lobbyistChannel(gifts, r.lobby.unread, r.lobby.partial);
}

function memberMoney(r: Reads, q: CommitteeMoneyQuery, { seat, l }: Person, tied: Set<number>): MemberMoney {
  const gap = fecGap(l);
  const mine = l ? [...r.comms.values()].filter((c) => c.candidate_ids.some((id) => l.fec.includes(id))) : [];
  const ids = new Set(mine.map((c) => c.committee_id));
  // Nothing could be asked of FEC for this member, or the list of committees is unknown: no FEC channel has a figure.
  const fecUnknown = gap ? unchecked<never>(gap.reason, [], gap.detail) : r.committeesFailure !== null ? unchecked<never>(r.committeesFailure) : null;
  const pac: PacChannel = !q.company.pacCommitteeId ? { status: "not_asked", reason: "no PAC committee id was given for the company" } : fecUnknown ?? pacFor(r.pac!, ids);
  const lobbyists: LobbyistChannel =
    !l ? unchecked(gap!.reason, [], gap!.detail)
    : r.committeesFailure !== null ? unchecked(r.committeesFailure) // the committee names a form is matched against are unknown
    : lobbyistsFor(r, { committeeNames: mine.map((c) => c.name), legislator: l }, tied);
  return {
    bioguide: seat.bioguide,
    name: l?.name ?? seat.bioguide,
    lastName: l?.last ?? null,
    party: l?.party ?? null,
    state: l?.state ?? null,
    title: seat.title,
    fecCandidateIds: l?.fec ?? [],
    committees: mine,
    employees: fecUnknown ?? employeesFor(r, ids),
    viaJoint: fecUnknown ?? jointFor(r, ids),
    pac,
    lobbyists,
  };
}

/** Each joint committee's gifts, labelled shared when it transferred to the committees of more than one member. */
function jointCommitteesOf(joint: Reads["joint"], comms: ReadonlyMap<string, FecCandidateCommittee>, people: readonly Person[]): Map<string, JointCommittee> {
  const ownersOf = (committeeId: string) =>
    people.filter(({ l }) => l && comms.get(committeeId)?.candidate_ids.some((id) => l.fec.includes(id))).map(({ seat }) => seat.bioguide);
  return new Map([...joint.jfcs].map(([id, j]) => {
    const transfersTo = [...new Set([...j.to].flatMap(ownersOf))];
    const rows = (joint.gifts?.rows ?? []).filter((x) => x.committee_id === id);
    return [id, jointCommittee({ committee_id: id, name: j.name, transfersTo }, rows, Boolean(joint.gifts?.truncated.includes(id)))];
  }));
}

/** Employer spellings over the members' own committees and the joint committees, with row counts. */
function spellingsOf(...reads: (EmployerGifts | null)[]) {
  const n = new Map<string, number>();
  for (const g of reads.flatMap((r) => r?.employersAsFiled ?? [])) n.set(g.employer, (n.get(g.employer) ?? 0) + g.rows);
  return [...n].map(([employer, rows]) => ({ employer, rows })).sort((a, b) => a.employer.localeCompare(b.employer));
}

/**
 * Each source read first checks `signal` (decision 064): once the person has left, no further read starts and the call rejects
 * with the abort. A read already sent finishes (each page is held to its own timeout in lib/sources/http.ts).
 */
function stoppable(d: MoneyDeps, signal?: AbortSignal): MoneyDeps {
  if (!signal) return d;
  const at = <A extends unknown[], R>(f: (...a: A) => Promise<R>) => (...a: A): Promise<R> => {
    signal.throwIfAborted();
    return f(...a);
  };
  return {
    ...d,
    getCandidateCommittees: at(d.getCandidateCommittees), getEmployerGifts: at(d.getEmployerGifts), getJointTransfers: at(d.getJointTransfers),
    getDisbursements: at(d.getDisbursements), getContributionsFrom: at(d.getContributionsFrom), getUnlinkedJointGifts: at(d.getUnlinkedJointGifts),
    lobbyistsOnClientForms: at(d.lobbyistsOnClientForms), getContributionsByLobbyist: at(d.getContributionsByLobbyist),
  };
}

export async function committeeMoney(q: CommitteeMoneyQuery, over: Partial<MoneyDeps> = {}, signal?: AbortSignal): Promise<CommitteeMoney> {
  const d: MoneyDeps = stoppable({ ...DEFAULTS, ...over }, signal);
  const seats = d.members(q.committeeCode);
  const people: Person[] = await Promise.all(seats.map(async (seat) => ({ seat, l: await d.legislator(seat.bioguide) })));
  const today = d.today();
  const first = Number(q.since.slice(0, 4));
  const ctx: Ctx = { q, d, periods: twoYearPeriodsSince(q.since, today), ldaYears: Array.from({ length: Number(today.slice(0, 4)) - first + 1 }, (_, i) => first + i) };

  const { comms, failure } = await readCommittees(ctx, [...new Set(people.flatMap((p) => p.l?.fec ?? []))]);
  const fecOk = failure === null && comms.size > 0;
  const gifts = fecOk ? await d.getEmployerGifts({ committeeIds: [...comms.keys()], employers: q.company.employerSpellings, twoYearPeriods: ctx.periods, minDate: q.since }) : null;
  const pac = failure === null && q.company.pacCommitteeId ? await readPac(ctx, q.company.pacCommitteeId) : null;
  const joint = fecOk ? await readJoint(ctx, comms) : { transfers: null, gifts: null, jfcs: new Map() as Jfcs };
  const lobby = await readLobbyists(ctx);
  // The members' committees unread: which J committees are theirs, or reached by their transfers, is unknown, so the block's
  // "filed under no candidate" cannot be told from theirs (final review 10, ledger Task 1b L12). Not asked, not guessed.
  const unattributed = failure !== null ? unchecked<never>(`the members' committees could not be read, so committees filed under no candidate cannot be told from theirs`) : await readUnattributed(ctx, comms, joint.jfcs.keys());
  const jointCommittees = jointCommitteesOf(joint, comms, people);
  const reads: Reads = { committeesFailure: failure, comms, gifts, pac, joint, jointCommittees, lobby };

  const tied = new Set<number>(); // indexes into lobby.items: lines some member's names are on
  const members = people.map((p) => memberMoney(reads, q, p, tied));
  return {
    committee: { code: q.committeeCode, name: committeeName(q.committeeCode) },
    rosterAsOf: ROSTER_AS_OF,
    seats: {
      count: seats.length,
      note: `The members the congress-legislators snapshot of ${ROSTER_AS_OF} lists on this committee (${seats.length} seats). Not a record of who attended or spoke at any hearing.`,
    },
    company: q.company,
    since: q.since,
    twoYearPeriods: ctx.periods,
    ldaYears: ctx.ldaYears,
    employersAsFiled: spellingsOf(gifts, joint.gifts),
    lobbyistsNamed: lobby.named,
    nearClients: lobby.nearClients,
    lobbyistGiftsElsewhere: lobby.items.length - tied.size,
    sharedJointCommittees: [...jointCommittees.values()].filter((c) => c.label === "shared joint committee"),
    unattributed,
    members,
  };
}
