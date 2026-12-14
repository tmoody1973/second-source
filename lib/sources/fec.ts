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
  entity_type: string | null;
  amount: number;
  date: string | null;
  filing_form: string | null;
  filedBy: "committee" | "campaign" | "unknown";
  /** This row's own filing image on docquery.fec.gov; null when the record carries none. */
  pdf_url: string | null;
};

type RawReceipt = Record<string, unknown> & { committee?: { name?: string } | null };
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
    entity_type: str(r.entity_type),
    amount,
    date: str(r.contribution_receipt_date),
    filing_form: form,
    filedBy: filedByForm(form),
    pdf_url: str(r.pdf_url),
  };
}

type Page = { results?: RawReceipt[]; pagination?: { last_indexes?: Record<string, string> | null } };

type SchedA = { committeeIds?: readonly string[]; contributorId?: string; twoYearPeriod: number; minAmount?: number };

/** One Schedule A query, paged by last_indexes. Shared by getReceipts and getContributionsFrom. */
async function scheduleA(q: SchedA, opts: { maxPages?: number } & HttpOpts): Promise<SourceResult<FecReceipt>> {
  const key = process.env.FEC_API_KEY;
  if (!key) return NO_KEY;
  const { maxPages = DEFAULT_MAX_PAGES, ...httpOpts } = opts;

  const seen = new Map<string, FecReceipt>();
  let cursor: Record<string, string> = {};
  let fetchedAt = "";
  let more = false;
  for (let page = 0; page < maxPages; page++) {
    const url = new URL("schedules/schedule_a/", BASE);
    for (const id of q.committeeIds ?? []) url.searchParams.append("committee_id", id);
    if (q.contributorId) url.searchParams.set("contributor_id", q.contributorId);
    url.searchParams.set("two_year_transaction_period", String(q.twoYearPeriod));
    if (q.minAmount !== undefined) url.searchParams.set("min_amount", String(q.minAmount));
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
    for (const row of body.results ?? []) {
      const rec = toReceipt(row);
      if (rec) seen.set(rec.sub_id, rec);
    }
    const next = body.pagination?.last_indexes;
    more = Boolean(next) && Object.keys(next as object).length > 0 && (body.results?.length ?? 0) > 0;
    if (!more) break;
    cursor = next as Record<string, string>;
  }
  if (seen.size === 0) return { status: "none", fetchedAt: fetchedAt || new Date().toISOString() };
  const rows = [...seen.values()];
  return { status: "ok", rows, fetchedAt, ...(more ? { truncated: { fetched: rows.length, reason: "page_cap" as const } } : {}) };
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
