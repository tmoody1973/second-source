import { getJson, type GetJsonOpts } from "./http";
import type { CouldNotCheck, SourceResult } from "./result";

const BASE = "https://api.open.fec.gov/v1/";
const MAX_COMMITTEES = 10; // OpenFEC answers 422 above this (data rule 8)
const DEFAULT_MAX_PAGES = 10;
const PER_PAGE = 100;

type HttpOpts = Pick<GetJsonOpts, "fetchImpl" | "sleepImpl" | "timeoutMs">;
const NO_KEY: CouldNotCheck = { status: "could_not_check", source: "fec", reason: "bad_request" };

export type FecCommittee = {
  committee_id: string;
  name: string;
  /** The sponsoring organisation, "NONE" when the committee has none. */
  affiliated_committee_name: string | null;
  organization_type: string | null;
  designation: string | null;
  committee_type: string | null;
  /** True when FEC's designation is "B" (its own label: Lobbyist/Registrant PAC). */
  lobbyist_registrant_pac: boolean;
  // The raw field's codes are not documented here; the app must not read meaning into it.
  lobbyist_registrant_pac_raw: string | null;
};

export async function getCommittee(id: string, opts: HttpOpts = {}): Promise<SourceResult<FecCommittee>> {
  const key = process.env.FEC_API_KEY;
  if (!key) return NO_KEY;
  const url = new URL(`committee/${encodeURIComponent(id)}/`, BASE);
  url.searchParams.set("api_key", key);
  const r = await getJson("fec", url, {}, { ...opts, list: true });
  if (r.status !== "ok") return r;
  const c = ((r.rows[0] as { results: Record<string, unknown>[] }).results)[0];
  const row: FecCommittee = {
    committee_id: String(c.committee_id),
    name: String(c.name ?? ""),
    affiliated_committee_name: (c.affiliated_committee_name as string | null) ?? null,
    organization_type: (c.organization_type as string | null) ?? null,
    designation: (c.designation as string | null) ?? null,
    committee_type: (c.committee_type as string | null) ?? null,
    lobbyist_registrant_pac: c.designation === "B",
    lobbyist_registrant_pac_raw: typeof c.lobbyist_registrant_pac === "string" ? c.lobbyist_registrant_pac : null,
  };
  return { status: "ok", rows: [row], fetchedAt: r.fetchedAt };
}

/**
 * Who filed the receipt line. A Schedule A row sits on the report of the committee that
 * RECEIVED the money, and `filing_form` names that report: F3, F3P and F3L are a candidate's
 * campaign committee reports; F3X is a PAC, party or other committee report. A missing or
 * unrecognised form is "unknown": we never guess who filed it.
 */
export function filedByForm(form: string | null | undefined): "committee" | "campaign" | "unknown" {
  if (form == null) return "unknown";
  if (/^F3[PL]?$/.test(form)) return "campaign";
  return /^F3X$/.test(form) ? "committee" : "unknown";
}

export type FecReceipt = {
  sub_id: string;
  committee_id: string;
  committee_name: string | null;
  contributor_name: string | null;
  contributor_id: string | null;
  /** The giver's employer exactly as filed: the record only says the person "lists X as employer". */
  contributor_employer: string | null;
  contributor_occupation: string | null;
  entity_type: string | null;
  /** "X" marks a memo line: it explains another line (a joint fundraising committee's transfer), it is not a gift of its own. */
  memo_code: string | null;
  /** When the giver is a committee: its FEC designation as FEC files it ("J" joint fundraising), read from the row's own
   *  contributor record. Absent on rows read before this field existed. */
  contributor_designation?: string | null;
  /** The receiving committee's own FEC designation and candidate ids, read from the row's embedded committee record. Set only by
   *  `getUnlinkedJointGifts`, which keeps rows whose record names no candidate. */
  committee_designation?: string | null;
  committee_candidate_ids?: readonly string[];
  amount: number;
  date: string | null;
  filing_form: string | null;
  filedBy: "committee" | "campaign" | "unknown";
  /** This row's own filing image on docquery.fec.gov; null when the record carries none. */
  pdf_url: string | null;
};

type RawReceipt = Record<string, unknown> & { committee?: { name?: string; designation?: unknown; candidate_ids?: unknown } | null; contributor?: { designation?: unknown } | null };
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/** Null for a row that cannot be cited or summed (no ids, or no numeric amount): it is dropped, never guessed. */
function toReceipt(r: RawReceipt): FecReceipt | null {
  const subId = r.sub_id == null || r.sub_id === "" ? null : String(r.sub_id);
  const committeeId = str(r.committee_id);
  const raw = r.contribution_receipt_amount;
  const amount = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!subId || !committeeId || !Number.isFinite(amount)) return null;
  const form = str(r.filing_form);
  return {
    sub_id: subId,
    committee_id: committeeId,
    committee_name: r.committee?.name ?? str(r.committee_name),
    contributor_name: str(r.contributor_name),
    contributor_id: str(r.contributor_id),
    contributor_employer: str(r.contributor_employer),
    contributor_occupation: str(r.contributor_occupation),
    entity_type: str(r.entity_type),
    memo_code: str(r.memo_code),
    contributor_designation: str(r.contributor?.designation),
    ...(Array.isArray(r.committee?.candidate_ids)
      ? { committee_designation: str(r.committee.designation), committee_candidate_ids: r.committee.candidate_ids.filter((x): x is string => typeof x === "string") }
      : {}),
    amount,
    date: str(r.contribution_receipt_date),
    filing_form: form,
    filedBy: filedByForm(form),
    pdf_url: str(r.pdf_url),
  };
}

type Page = { results?: RawReceipt[]; pagination?: { count?: number; is_count_exact?: boolean; last_indexes?: Record<string, string> | null } };

/**
 * One OpenFEC itemized query (Schedule A or B), paged by last_indexes until a page comes back empty. Rows are kept once each by
 * sub_id; a row `toRow` cannot read is dropped. `truncated` when the page cap stopped it with more left; with `countOf`, it also
 * carries the count FEC gave, when FEC says that count is exact.
 */
async function pagedItems<T extends { sub_id: string }>(
  path: string,
  params: readonly (readonly [string, string])[],
  toRow: (r: RawReceipt) => T | null,
  opts: { maxPages?: number; countOf?: boolean } & HttpOpts,
): Promise<SourceResult<T>> {
  const key = process.env.FEC_API_KEY;
  if (!key) return NO_KEY;
  const { maxPages = DEFAULT_MAX_PAGES, countOf = false, ...httpOpts } = opts;
  const seen = new Map<string, T>();
  let cursor: Record<string, string> = {};
  let fetchedAt = "";
  let more = false;
  let of: number | undefined;
  for (let page = 0; page < maxPages; page++) {
    const url = new URL(path, BASE);
    for (const [k, v] of params) url.searchParams.append(k, v);
    url.searchParams.set("per_page", String(PER_PAGE));
    url.searchParams.set("api_key", key);
    for (const [k, v] of Object.entries(cursor)) url.searchParams.set(k, v);

    const r = await getJson("fec", url, {}, { ...httpOpts, list: true });
    if (r.status === "could_not_check") return r;
    fetchedAt = r.fetchedAt;
    if (r.status === "none") {
      more = false;
      break;
    }
    const body = r.rows[0] as Page;
    if (countOf && body.pagination?.is_count_exact === true) of ??= body.pagination.count;
    for (const row of body.results ?? []) {
      const rec = toRow(row);
      if (rec) seen.set(rec.sub_id, rec);
    }
    const next = body.pagination?.last_indexes;
    more = Boolean(next) && Object.keys(next as object).length > 0 && (body.results?.length ?? 0) > 0;
    if (!more) break;
    cursor = next as Record<string, string>;
  }
  // "none" only when FEC listed nothing more: a capped read whose rows could all not be read is partial and empty (rule 5).
  if (seen.size === 0 && !more) return { status: "none", fetchedAt: fetchedAt || new Date().toISOString() };
  const rows = [...seen.values()];
  return { status: "ok", rows, fetchedAt, ...(more ? { truncated: { fetched: rows.length, reason: "page_cap" as const, ...(of !== undefined ? { of } : {}) } } : {}) };
}

type SchedA = {
  committeeIds?: readonly string[];
  contributorId?: string;
  /** OpenFEC matches this as words, not as the exact string: "ANTHROPIC" also returns "ANTHROPIC PBC" (checked live 2026-12-18). */
  contributorEmployer?: string;
  individualsOnly?: boolean;
  /** is_individual=false: rows from committees only. */
  committeesOnly?: boolean;
  /** recipient_committee_designation: the receiving committee's FEC designation ("J" joint fundraising). */
  recipientDesignation?: string;
  /** FEC's line code, "F3-12" for transfers in from authorized and joint committees. */
  lineNumber?: string;
  twoYearPeriod: number;
  minAmount?: number;
  /** Earliest contribution date, YYYY-MM-DD. */
  minDate?: string;
};

/** One Schedule A query. Shared by getReceipts, getContributionsFrom and getEmployerGifts. */
function scheduleA(q: SchedA, opts: { maxPages?: number } & HttpOpts): Promise<SourceResult<FecReceipt>> {
  const params: [string, string][] = (q.committeeIds ?? []).map((id) => ["committee_id", id]);
  if (q.contributorId) params.push(["contributor_id", q.contributorId]);
  if (q.contributorEmployer) params.push(["contributor_employer", q.contributorEmployer]);
  if (q.individualsOnly) params.push(["is_individual", "true"]);
  if (q.committeesOnly) params.push(["is_individual", "false"]);
  if (q.recipientDesignation) params.push(["recipient_committee_designation", q.recipientDesignation]);
  if (q.lineNumber) params.push(["line_number", q.lineNumber]);
  if (q.minDate) params.push(["min_date", q.minDate]);
  params.push(["two_year_transaction_period", String(q.twoYearPeriod)]);
  if (q.minAmount !== undefined) params.push(["min_amount", String(q.minAmount)]);
  return pagedItems("schedules/schedule_a/", params, toReceipt, opts);
}

/** One line of a committee's Schedule B (its disbursements), as that committee filed it. */
export type FecDisbursement = {
  sub_id: string;
  /** The committee that paid, whose report this line is on. */
  committee_id: string;
  /** The receiving committee's FEC id as the payer filed it: an identifier, null for a payee that is not a committee. */
  recipient_committee_id: string | null;
  recipient_name: string | null;
  amount: number;
  date: string | null;
  description: string | null;
  memo_code: string | null;
  line_number: string | null;
  /** This line's filing image on docquery.fec.gov; null when the record carries none. */
  pdf_url: string | null;
};

function toDisbursement(r: RawReceipt): FecDisbursement | null {
  const subId = r.sub_id == null || r.sub_id === "" ? null : String(r.sub_id);
  const committeeId = str(r.committee_id);
  const raw = r.disbursement_amount;
  const amount = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!subId || !committeeId || !Number.isFinite(amount)) return null;
  return {
    sub_id: subId,
    committee_id: committeeId,
    recipient_committee_id: str(r.recipient_committee_id),
    recipient_name: str(r.recipient_name),
    amount,
    date: str(r.disbursement_date),
    description: str(r.disbursement_description),
    memo_code: str(r.memo_code),
    line_number: str(r.line_number),
    pdf_url: str(r.pdf_url),
  };
}

/** A committee's own Schedule B for one two-year period, every page (up to `maxPages`), as that committee filed it. */
export function getDisbursements(
  q: { committeeId: string; twoYearPeriod: number; minDate?: string; maxPages?: number },
  opts: HttpOpts = {},
): Promise<SourceResult<FecDisbursement>> {
  const params: [string, string][] = [["committee_id", q.committeeId], ["two_year_transaction_period", String(q.twoYearPeriod)]];
  if (q.minDate) params.push(["min_date", q.minDate]);
  return pagedItems("schedules/schedule_b/", params, toDisbursement, { maxPages: q.maxPages, countOf: true, ...opts });
}

/** Money received BY these committees (Schedule A, committee_id = the receiver). */
export async function getReceipts(
  q: { committeeIds: readonly string[]; twoYearPeriod: number; minAmount?: number },
  opts: { maxPages?: number } & HttpOpts = {},
): Promise<SourceResult<FecReceipt>> {
  if (q.committeeIds.length > MAX_COMMITTEES) throw new RangeError(`OpenFEC takes at most ${MAX_COMMITTEES} committee ids per call`);
  return scheduleA(q, opts);
}

/**
 * Money given BY one committee to others (Schedule A filtered by contributor_id, verified live:
 * the filter works). Each row sits on the RECEIVING committee's report: committee_id is the
 * recipient, `filedBy` says whose report it is, and pdf_url is that report's image.
 */
export async function getContributionsFrom(
  q: { committeeId: string; twoYearPeriod: number; maxPages?: number },
  opts: HttpOpts = {},
): Promise<SourceResult<FecReceipt>> {
  return scheduleA({ contributorId: q.committeeId, twoYearPeriod: q.twoYearPeriod }, { maxPages: q.maxPages, ...opts });
}

/** `xs` in runs of at most `n`. */
const chunks = <T>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** What a read over many committees found, committee by committee. */
export type BatchedRead = {
  /** Rows on the asked committees' own reports, once each (by sub_id). */
  rows: readonly FecReceipt[];
  /** Committees whose every query answered in full. */
  checked: readonly string[];
  /** Committees whose rows stopped at the page cap with more left: a partial list. */
  truncated: readonly string[];
  /** Committees a query could not read: their rows, if any, are unknown. */
  unchecked: readonly { committeeIds: readonly string[]; reason: CouldNotCheck }[];
  fetchedAt: string;
};

/** Runs `queries` for each run of at most 10 of `committeeIds`, keeping the rows `keep` accepts that sit on an asked committee. */
async function batchedA(
  committeeIds: readonly string[],
  queries: (batch: readonly string[]) => SchedA[],
  keep: (r: FecReceipt) => boolean,
  opts: { maxPages?: number } & HttpOpts,
): Promise<BatchedRead> {
  const asked = new Set(committeeIds);
  const seen = new Map<string, FecReceipt>();
  const truncated = new Set<string>();
  const unchecked: { committeeIds: readonly string[]; reason: CouldNotCheck }[] = [];
  const failed = new Set<string>();
  let fetchedAt = "";
  for (const batch of chunks([...asked], MAX_COMMITTEES)) {
    for (const q of queries(batch)) {
      // ponytail: one query at a time; OpenFEC's per-minute limit is the ceiling, not our concurrency.
      const r = await scheduleA(q, opts);
      if (r.status === "could_not_check") {
        if (!batch.some((id) => failed.has(id))) unchecked.push({ committeeIds: batch, reason: r });
        batch.forEach((id) => failed.add(id));
        continue;
      }
      fetchedAt = r.fetchedAt > fetchedAt ? r.fetchedAt : fetchedAt;
      if (r.status === "none") continue;
      if (r.truncated) batch.forEach((id) => truncated.add(id));
      for (const row of r.rows) if (asked.has(row.committee_id) && keep(row)) seen.set(row.sub_id, row);
    }
  }
  return {
    rows: [...seen.values()],
    checked: [...asked].filter((id) => !failed.has(id) && !truncated.has(id)),
    truncated: [...truncated].filter((id) => !failed.has(id)),
    unchecked,
    fetchedAt: fetchedAt || new Date().toISOString(),
  };
}

/** Case and runs of spaces set aside, nothing else: "Anthropic  pbc" is "ANTHROPIC PBC", "ANTHROPIC, PBC" is not. */
const asFiled = (s: string): string => s.trim().replace(/\s+/g, " ").toUpperCase();
/** True when a row's filed employer is one of `employers` as filed (asFiled): never a word match. */
export const filedUnder = (employers: readonly string[]): ((employer: string | null) => boolean) => {
  const set = new Set(employers.map(asFiled));
  return (employer) => employer !== null && set.has(asFiled(employer));
};

export type EmployerGifts = BatchedRead & {
  /** Every employer string the rows carry, as filed, with how many rows carry it: OpenFEC's employer match is by words, so a
   *  row filed under a spelling that was not asked is dropped (filedUnder), so only asked spellings are listed. */
  employersAsFiled: readonly { employer: string; rows: number }[];
};

/**
 * Individuals' gifts to these committees where the giver's filed employer matches one of `employers` (Schedule A, OpenFEC).
 * Asked per employer spelling, per two-year period, per run of at most 10 committee ids. A row is kept only when it sits on
 * one of the asked committees' reports, is an individual's (a conduit's own copy, ActBlue or WinRed, is never counted twice), and
 * carries one of the asked spellings as filed (filedUnder): OpenFEC matches employers by word prefix, so asking "ANTHROPIC" also
 * returns "ANTHROPIC PBC" rows, and those count only when that spelling was asked too (decision 066). Memo lines are included,
 * marked by memo_code.
 */
export async function getEmployerGifts(
  q: { committeeIds: readonly string[]; employers: readonly string[]; twoYearPeriods: readonly number[]; minDate?: string },
  opts: { maxPages?: number } & HttpOpts = {},
): Promise<EmployerGifts> {
  const filed = filedUnder(q.employers);
  const read = await batchedA(
    q.committeeIds,
    (batch) => q.employers.flatMap((employer) => q.twoYearPeriods.map((twoYearPeriod) => ({ committeeIds: batch, contributorEmployer: employer, individualsOnly: true, twoYearPeriod, minDate: q.minDate }))),
    (row) => row.entity_type === "IND" && filed(row.contributor_employer),
    opts,
  );
  const spellings = new Map<string, number>();
  for (const r of read.rows) if (r.contributor_employer) spellings.set(r.contributor_employer, (spellings.get(r.contributor_employer) ?? 0) + 1);
  return { ...read, employersAsFiled: [...spellings].map(([employer, rows]) => ({ employer, rows })).sort((a, b) => a.employer.localeCompare(b.employer)) };
}

/**
 * Individuals' employer gifts to joint fundraising (J) committees that FEC files under no candidate (decision 056). One query per
 * employer spelling and period, with no committee id: OpenFEC answers for every J committee, and each row carries its own
 * committee record, so "no candidate id" is read from FEC's record (an empty `candidate_ids`), never from a name. Rows without that
 * record, memo lines and non-individuals are dropped. Any query that fails makes the whole read could-not-check.
 */
export async function getUnlinkedJointGifts(
  q: { employers: readonly string[]; twoYearPeriods: readonly number[]; minDate?: string },
  opts: { maxPages?: number } & HttpOpts = {},
): Promise<SourceResult<FecReceipt>> {
  const seen = new Map<string, FecReceipt>();
  const filed = filedUnder(q.employers);
  let truncated = false;
  let fetchedAt = "";
  for (const employer of q.employers) {
    for (const twoYearPeriod of q.twoYearPeriods) {
      const r = await scheduleA({ contributorEmployer: employer, individualsOnly: true, recipientDesignation: "J", twoYearPeriod, minDate: q.minDate }, opts);
      if (r.status === "could_not_check") return r;
      fetchedAt = r.fetchedAt > fetchedAt ? r.fetchedAt : fetchedAt;
      if (r.status === "none") continue;
      truncated ||= Boolean(r.truncated);
      for (const row of r.rows) {
        if (row.entity_type === "IND" && filed(row.contributor_employer) && row.memo_code !== "X" && row.committee_designation === "J" && row.committee_candidate_ids?.length === 0) seen.set(row.sub_id, row);
      }
    }
  }
  fetchedAt ||= new Date().toISOString();
  // A read cut short is never "none": it answers ok with what it kept (maybe nothing) and says it stopped early.
  if (seen.size === 0 && !truncated) return { status: "none", fetchedAt };
  const rows = [...seen.values()];
  return { status: "ok", rows, fetchedAt, ...(truncated ? { truncated: { fetched: rows.length, reason: "page_cap" as const } } : {}) };
}

/**
 * Transfers in from joint fundraising committees on these committees' own reports (Schedule A line 12, givers that are
 * committees). A row is kept only when the giver's own FEC record is designated J, by FEC's id, and it is not a memo line.
 */
export function getJointTransfers(
  q: { committeeIds: readonly string[]; twoYearPeriods: readonly number[]; minDate?: string },
  opts: { maxPages?: number } & HttpOpts = {},
): Promise<BatchedRead> {
  return batchedA(
    q.committeeIds,
    (batch) => q.twoYearPeriods.map((twoYearPeriod) => ({ committeeIds: batch, committeesOnly: true, lineNumber: "F3-12", twoYearPeriod, minDate: q.minDate })),
    (row) => row.memo_code !== "X" && row.contributor_id !== null && row.contributor_designation === "J",
    opts,
  );
}

/** The designations that can make a committee the member's: P principal campaign, A authorized by the candidate, J joint
 *  fundraising, D leadership PAC. U (unauthorized) is filed as not the candidate's, so it is left out. An A committee counts only
 *  when FEC files it under one of the asked candidate ids (see `isMembers`); decision 055. */
const MEMBER_DESIGNATIONS = new Set(["P", "A", "J", "D"]);

export type FecCandidateCommittee = {
  committee_id: string;
  name: string;
  /** P principal campaign, A authorized, J joint fundraising, D leadership PAC: FEC's own codes (MEMBER_DESIGNATIONS). */
  designation: string | null;
  committee_type: string | null;
  /** candidate: the committee is filed as the candidate's (P, A, J). sponsor: the candidate is its sponsor (a leadership PAC). */
  link: "candidate" | "sponsor";
  /** The candidate ids the committee record names, as filed: a shared identifier, never a name match. */
  candidate_ids: readonly string[];
};

/**
 * Committees active in `cycle` that FEC links to these candidate ids: by candidate_id (campaign, authorized, joint fundraising)
 * and by sponsor_candidate_id (leadership PACs). Both lists must answer: a leadership PAC that went unread is not "none".
 */
export async function getCandidateCommittees(
  candidateIds: readonly string[],
  cycle: number,
  opts: HttpOpts = {},
): Promise<SourceResult<FecCandidateCommittee>> {
  const key = process.env.FEC_API_KEY;
  if (!key) return NO_KEY;
  const out = new Map<string, FecCandidateCommittee>();
  let fetchedAt = "";
  for (const [param, link] of [["candidate_id", "candidate"], ["sponsor_candidate_id", "sponsor"]] as const) {
    for (const batch of chunks([...new Set(candidateIds)], MAX_COMMITTEES)) {
      for (let page = 1; page <= DEFAULT_MAX_PAGES; page++) {
        const url = new URL("committees/", BASE);
        for (const id of batch) url.searchParams.append(param, id);
        url.searchParams.set("cycle", String(cycle));
        url.searchParams.set("per_page", String(PER_PAGE));
        url.searchParams.set("page", String(page));
        url.searchParams.set("api_key", key);
        const r = await getJson("fec", url, {}, { ...opts, list: true });
        if (r.status === "could_not_check") return r;
        fetchedAt = r.fetchedAt;
        if (r.status === "none") break;
        const body = r.rows[0] as { results: Record<string, unknown>[]; pagination?: { pages?: number } };
        for (const c of body.results) {
          const id = str(c.committee_id);
          if (!id || !MEMBER_DESIGNATIONS.has(str(c.designation) ?? "")) continue;
          const raw = (link === "candidate" ? c.candidate_ids : c.sponsor_candidate_ids) as unknown;
          const ids = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
          // An A committee is the member's own only when its record names the member's candidate id; a sponsor link is not that.
          // `candidate_ids` can name several members (for example C00577999 names H6IN03229 and S4IN00196), hence `some`.
          if (c.designation === "A" && (link !== "candidate" || !ids.some((x) => batch.includes(x)))) continue;
          const seen = out.get(id);
          // Found by both lists: the first (the candidate link and its designation) stays; the ids are joined.
          out.set(id, seen
            ? { ...seen, candidate_ids: [...new Set([...seen.candidate_ids, ...ids])] }
            : { committee_id: id, name: String(c.name ?? ""), designation: str(c.designation), committee_type: str(c.committee_type), link, candidate_ids: ids });
        }
        if (page >= (body.pagination?.pages ?? 1)) break;
        // ponytail: more than 10 pages (1,000 committees for 10 candidates) is not a real case; it would stop here unmarked.
      }
    }
  }
  if (out.size === 0) return { status: "none", fetchedAt };
  return { status: "ok", rows: [...out.values()], fetchedAt };
}

export type FecForm1 = {
  committee_id: string;
  pdf_url: string;
  receipt_date: string | null;
  /** The whole /filings/ row, kept so the record shows what it was read from. */
  filing: Readonly<Record<string, unknown>>;
};

/** A committee's latest Form 1 (statement of organization) that carries its own pdf_url. */
export async function getForm1(id: string, opts: HttpOpts = {}): Promise<SourceResult<FecForm1>> {
  const key = process.env.FEC_API_KEY;
  if (!key) return NO_KEY;
  const url = new URL("filings/", BASE);
  url.searchParams.set("committee_id", id);
  url.searchParams.set("form_type", "F1");
  url.searchParams.set("sort", "-receipt_date");
  url.searchParams.set("per_page", "5");
  url.searchParams.set("api_key", key);
  const r = await getJson("fec", url, {}, { ...opts, list: true });
  if (r.status !== "ok") return r;
  const rows = (r.rows[0] as { results: Record<string, unknown>[] }).results;
  const latest = rows.find((x) => x.form_type === "F1" && str(x.pdf_url));
  if (!latest) return { status: "none", fetchedAt: r.fetchedAt };
  return { status: "ok", rows: [{ committee_id: id, pdf_url: str(latest.pdf_url) as string, receipt_date: str(latest.receipt_date), filing: latest }], fetchedAt: r.fetchedAt };
}
