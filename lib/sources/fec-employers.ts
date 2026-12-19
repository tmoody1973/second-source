// FEC's employer summary: itemized individual gifts aggregated by the giver's filed employer, per receiving committee and cycle
// (GET /v1/schedules/schedule_a/by_employer/, OpenFEC OpenAPI at api.open.fec.gov/swagger/, read 2026-12-18). `employer` is a
// full-text filter: each word is matched as a prefix (openFEC filters.py filter_fulltext_NA, utils.py parse_fulltext), so
// "ANTHROPIC" also returns "ANTHROPIC PBC". Used ONLY to find the spellings an employer is filed under (decision 066): the
// summary's dollar `total` is dropped here and never leaves this file. Server-only.
import { getJson, type GetJsonOpts } from "./http";
import type { CouldNotCheck } from "./result";

const URL_BASE = "https://api.open.fec.gov/v1/schedules/schedule_a/by_employer/";
export const SUMMARY_PER_PAGE = 100;

export type HttpOpts = Pick<GetJsonOpts, "fetchImpl" | "sleepImpl" | "timeoutMs">;
/** One summary row: a spelling as filed and FEC's own count of the gifts behind it, on one committee. No dollars. */
export type EmployerSummaryRow = { employer: string; count: number };
/** `of`: summary rows FEC lists for the query; `pages`: how many pages that is. */
export type EmployerSummaryPage = { status: "ok"; rows: readonly EmployerSummaryRow[]; of: number; pages: number; fetchedAt: string } | { status: "none"; fetchedAt: string } | CouldNotCheck;

const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : 0);

/** One page of the summary for `employer` in `cycle`, largest counts first. */
export async function getEmployerSummaryPage(q: { employer: string; cycle: number; page: number }, opts: HttpOpts = {}): Promise<EmployerSummaryPage> {
  const key = process.env.FEC_API_KEY;
  if (!key) return { status: "could_not_check", source: "fec", reason: "bad_request" };
  const url = new URL(URL_BASE);
  for (const [k, v] of [["employer", q.employer], ["cycle", String(q.cycle)], ["per_page", String(SUMMARY_PER_PAGE)], ["sort", "-count"], ["page", String(q.page)], ["api_key", key]]) url.searchParams.set(k!, v!);
  const r = await getJson("fec", url, {}, { ...opts, list: true });
  if (r.status !== "ok") return r;
  const body = r.rows[0] as { results: Record<string, unknown>[]; pagination?: { count?: unknown; pages?: unknown } };
  const rows = body.results.flatMap((x) => (typeof x.employer === "string" && x.employer.trim() !== "" ? [{ employer: x.employer, count: num(x.count) }] : []));
  return { status: "ok", rows, of: num(body.pagination?.count), pages: num(body.pagination?.pages), fetchedAt: r.fetchedAt };
}
