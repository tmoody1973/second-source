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
  /** True when OpenFEC flags the PAC as a lobbyist/registrant PAC. Null when it does not say. */
  lobbyist_registrant_pac: boolean | null;
  /** The raw OpenFEC value. The live API sends a code ("E" for TNC's PAC), not a boolean. */
  lobbyist_registrant_pac_raw: string | boolean | null;
};

// ponytail: the live value is a code whose full list OpenFEC does not publish; any value other than
// null, false or "N" counts as flagged, and the raw value rides along so a screen can show it.
const flagged = (v: unknown): boolean | null => (v == null ? null : !(v === false || v === "N" || v === ""));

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
    lobbyist_registrant_pac: flagged(c.lobbyist_registrant_pac),
    lobbyist_registrant_pac_raw: (c.lobbyist_registrant_pac as string | boolean | null) ?? null,
  };
  return { status: "ok", rows: [row], fetchedAt: r.fetchedAt };
}

/**
 * Who filed the receipt line. A Schedule A row sits on the report of the committee that
 * RECEIVED the money, and `filing_form` names that report: F3, F3P and F3L are a candidate's
 * campaign committee reports; every other form (F3X and the rest) is a PAC, party or other
 * committee report. The screen uses this so it never implies a person gave money a committee reported.
 */
export function filedByForm(form: string | null | undefined): "committee" | "campaign" {
  return form != null && /^F3[PL]?$/.test(form) ? "campaign" : "committee";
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
  filedBy: "committee" | "campaign";
  /** This row's own filing image on docquery.fec.gov. */
  pdf_url: string;
};

type RawReceipt = Record<string, unknown> & { committee?: { name?: string } | null };
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

function toReceipt(r: RawReceipt): FecReceipt {
  const form = str(r.filing_form);
  return {
    sub_id: String(r.sub_id),
    committee_id: String(r.committee_id),
    committee_name: r.committee?.name ?? str(r.committee_name),
    contributor_name: str(r.contributor_name),
    contributor_id: str(r.contributor_id),
    entity_type: str(r.entity_type),
    amount: Number(r.contribution_receipt_amount),
    date: str(r.contribution_receipt_date),
    filing_form: form,
    filedBy: filedByForm(form),
    pdf_url: String(r.pdf_url),
  };
}

type Page = { results?: RawReceipt[]; pagination?: { last_indexes?: Record<string, string> | null } };

export async function getReceipts(
  q: { committeeIds: readonly string[]; twoYearPeriod: number; minAmount?: number },
  opts: { maxPages?: number } & HttpOpts = {},
): Promise<SourceResult<FecReceipt>> {
  if (q.committeeIds.length > MAX_COMMITTEES) throw new RangeError(`OpenFEC takes at most ${MAX_COMMITTEES} committee ids per call`);
  const key = process.env.FEC_API_KEY;
  if (!key) return NO_KEY;
  const { maxPages = DEFAULT_MAX_PAGES, ...httpOpts } = opts;

  const seen = new Map<string, FecReceipt>();
  let cursor: Record<string, string> = {};
  let fetchedAt = "";
  for (let page = 0; page < maxPages; page++) {
    const url = new URL("schedules/schedule_a/", BASE);
    for (const id of q.committeeIds) url.searchParams.append("committee_id", id);
    url.searchParams.set("two_year_transaction_period", String(q.twoYearPeriod));
    if (q.minAmount !== undefined) url.searchParams.set("min_amount", String(q.minAmount));
    url.searchParams.set("per_page", String(PER_PAGE));
    url.searchParams.set("api_key", key);
    for (const [k, v] of Object.entries(cursor)) url.searchParams.set(k, v);

    const r = await getJson("fec", url, {}, { ...httpOpts, list: true });
    if (r.status === "could_not_check") return r;
    fetchedAt = r.fetchedAt;
    if (r.status === "none") break;
    const body = r.rows[0] as Page;
    for (const row of body.results ?? []) seen.set(String(row.sub_id), toReceipt(row));
    const next = body.pagination?.last_indexes;
    if (!next || Object.keys(next).length === 0) break;
    cursor = next;
  }
  if (seen.size === 0) return { status: "none", fetchedAt: fetchedAt || new Date().toISOString() };
  return { status: "ok", rows: [...seen.values()], fetchedAt };
}
