import { getJson, type GetJsonOpts } from "./http";
import type { CouldNotCheck, SourceResult } from "./result";

// Congress.gov API v3 (checked against github.com/LibraryOfCongress/api.congress.gov via Context7):
//   GET /bill/{congress}/{billType}/{billNumber}             detail: sponsors, latestAction, title, policyArea
//   GET /bill/{congress}/{billType}/{billNumber}/actions      { actions[], pagination }
//   GET /bill/{congress}/{billType}/{billNumber}/cosponsors   { cosponsors[], pagination }
//   GET /bill/{congress}/{billType}/{billNumber}/committees   { committees[], pagination }
//   GET /bill/{congress}/{billType}/{billNumber}/summaries    { summaries[], pagination }: CRS summaries, HTML text
//   GET /bill/{congress}/{billType}/{billNumber}/titles       { titles[{ title, titleType, titleTypeCode }], pagination }: every
//     display, popular, short and official title of every version (checked via Context7, 2026-12-17)
// Cosponsors carry sponsorshipDate, isOriginalCosponsor and, when one withdrew, sponsorshipWithdrawnDate; the detail's laws
// list gives a law's number ("119-12").
// The list endpoints take limit (max 250) and offset; the key goes in api_key.
const BASE = "https://api.congress.gov/v3/";
const PAGE = 250;
const MAX_PAGES = 10;

export type CongressBillRef = { congress: number; type: string; number: number };
export type BillAction = { actionDate: string; text: string; type?: string; actionCode?: string };
export type BillMember = { bioguideId: string; fullName: string; party: string; state: string; district?: number; firstName?: string; middleName?: string; lastName?: string };
export type BillCosponsor = BillMember & { sponsorshipDate?: string; isOriginalCosponsor?: boolean; sponsorshipWithdrawnDate?: string };
/** A Congressional Research Service summary: one per version of the bill, HTML as Congress.gov serves it. */
export type BillSummary = { actionDate: string; actionDesc: string; text: string; updateDate?: string; versionCode?: string };
export type BillCommittee = {
  name: string;
  systemCode: string;
  chamber: string;
  activities: readonly { name: string; date: string }[];
};
export type CongressBill = {
  congress: number;
  type: string;
  number: string;
  title: string;
  introducedDate?: string;
  originChamber?: string;
  policyArea?: string;
  legislationUrl?: string;
  sponsors: readonly BillMember[];
  cosponsors: readonly BillCosponsor[];
  committees: readonly BillCommittee[];
  actions: readonly BillAction[];
  latestAction: { actionDate: string; text: string } | null;
  /** Absent on a record cached before the bill card (it read no summaries): unknown, not "none published". */
  summaries?: readonly BillSummary[];
  laws?: readonly { number: string; type: string }[];
  /** Every title the bill has carried, once each: H.R. 4346 (117th) is the "CHIPS and Science Act", the "CHIPS Act of 2022"
   * and the "Supreme Court Security Funding Act of 2022". Absent on a record cached before titles were read. */
  titles?: readonly string[];
};

type HttpOpts = Pick<GetJsonOpts, "fetchImpl" | "sleepImpl" | "timeoutMs">;
const NO_KEY: CouldNotCheck = { status: "could_not_check", source: "congress", reason: "bad_request" };

function endpoint(path: string, key: string, offset?: number): URL {
  const u = new URL(path, BASE);
  u.searchParams.set("format", "json");
  u.searchParams.set("api_key", key);
  if (offset !== undefined) {
    u.searchParams.set("limit", String(PAGE));
    u.searchParams.set("offset", String(offset));
  }
  return u;
}

type Listed<T> = { items: readonly T[]; truncated: boolean };

/** Every item of one list endpoint, paged by offset. Fails whole if any page fails; `truncated` when the page cap left more. */
async function listAll<T>(path: string, field: string, key: string, opts: HttpOpts): Promise<CouldNotCheck | Listed<T>> {
  const items: T[] = [];
  let truncated = false;
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = await getJson("congress", endpoint(path, key, page * PAGE), {}, opts);
    if (r.status === "could_not_check") return r;
    if (r.status === "none") break;
    const body = r.rows[0] as Record<string, unknown> & { pagination?: { count?: number } };
    const got = body[field];
    if (!Array.isArray(got)) return { status: "could_not_check", source: "congress", reason: "server_error" };
    items.push(...(got as T[]));
    if (got.length < PAGE || items.length >= (body.pagination?.count ?? 0)) break;
    truncated = page === MAX_PAGES - 1;
  }
  return { items, truncated };
}

export async function getBill(b: CongressBillRef, opts: HttpOpts = {}): Promise<SourceResult<CongressBill>> {
  const key = process.env.CONGRESS_API_KEY;
  if (!key) return NO_KEY;
  const base = `bill/${b.congress}/${encodeURIComponent(b.type.toLowerCase())}/${b.number}`;
  const detail = await getJson("congress", endpoint(base, key), {}, opts);
  if (detail.status === "could_not_check") {
    // A bill that does not exist is a real answer: no records.
    return detail.httpStatus === 404 ? { status: "none", fetchedAt: new Date().toISOString() } : detail;
  }
  if (detail.status === "none") return detail;
  const bill = (detail.rows[0] as { bill?: Record<string, unknown> }).bill;
  if (!bill) return { status: "could_not_check", source: "congress", reason: "server_error" };

  const [actions, cosponsors, committees, summaries, titles] = await Promise.all([
    listAll<BillAction>(`${base}/actions`, "actions", key, opts),
    listAll<BillCosponsor>(`${base}/cosponsors`, "cosponsors", key, opts),
    listAll<BillCommittee>(`${base}/committees`, "committees", key, opts),
    listAll<BillSummary>(`${base}/summaries`, "summaries", key, opts),
    listAll<{ title?: string }>(`${base}/titles`, "titles", key, opts),
  ]);
  if ("status" in actions) return actions;
  if ("status" in cosponsors) return cosponsors;
  if ("status" in committees) return committees;
  if ("status" in summaries) return summaries;
  if ("status" in titles) return titles;

  const row: CongressBill = {
    congress: Number(bill.congress),
    type: String(bill.type),
    number: String(bill.number),
    title: String(bill.title ?? ""),
    introducedDate: bill.introducedDate as string | undefined,
    originChamber: bill.originChamber as string | undefined,
    policyArea: (bill.policyArea as { name?: string } | undefined)?.name,
    legislationUrl: bill.legislationUrl as string | undefined,
    sponsors: (bill.sponsors as readonly BillMember[] | undefined) ?? [],
    cosponsors: cosponsors.items,
    committees: committees.items,
    actions: actions.items,
    latestAction: (bill.latestAction as CongressBill["latestAction"]) ?? null,
    summaries: summaries.items,
    laws: (bill.laws as CongressBill["laws"]) ?? [],
    titles: [...new Set(titles.items.flatMap((t) => (typeof t.title === "string" && t.title.trim() ? [t.title.trim()] : [])))],
  };
  const cut = actions.truncated || cosponsors.truncated || committees.truncated;
  const fetched = actions.items.length + cosponsors.items.length + committees.items.length;
  return { status: "ok", rows: [row], fetchedAt: detail.fetchedAt, ...(cut ? { truncated: { fetched, reason: "page_cap" as const } } : {}) };
}

/** A bill as a "Did you mean one of these?" choice (Task 32c): its detail record only, one request. */
export type BillBrief = {
  congress: number;
  type: string;
  number: string;
  title: string;
  latestAction: { actionDate: string; text: string } | null;
  /** The sponsor as Congress.gov writes the name: "Sen. Coons, Christopher A. [D-DE]". */
  sponsor: string | null;
  legislationUrl?: string;
};

export async function getBillBrief(b: CongressBillRef, opts: HttpOpts = {}): Promise<SourceResult<BillBrief>> {
  const key = process.env.CONGRESS_API_KEY;
  if (!key) return NO_KEY;
  const detail = await getJson("congress", endpoint(`bill/${b.congress}/${encodeURIComponent(b.type.toLowerCase())}/${b.number}`, key), {}, opts);
  if (detail.status === "could_not_check") return detail.httpStatus === 404 ? { status: "none", fetchedAt: new Date().toISOString() } : detail;
  if (detail.status === "none") return detail;
  const bill = (detail.rows[0] as { bill?: Record<string, unknown> }).bill;
  if (!bill || typeof bill.title !== "string") return { status: "could_not_check", source: "congress", reason: "server_error" };
  const sponsor = (bill.sponsors as readonly BillMember[] | undefined)?.[0]?.fullName ?? null;
  return {
    status: "ok",
    rows: [{ congress: Number(bill.congress), type: String(bill.type), number: String(bill.number), title: bill.title, latestAction: (bill.latestAction as BillBrief["latestAction"]) ?? null, sponsor, ...(typeof bill.legislationUrl === "string" ? { legislationUrl: bill.legislationUrl } : {}) }],
    fetchedAt: detail.fetchedAt,
  };
}
