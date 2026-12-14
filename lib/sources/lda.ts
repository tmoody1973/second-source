import { getJson, type GetJsonOpts } from "./http";
import type { SourceResult } from "./result";

const BASE = "https://lda.gov/api/v1/";
const DEFAULT_MAX_PAGES = 20; // ponytail: 25 rows a page; raise per call for a wide search

export type LdaActivity = {
  general_issue_code?: string;
  description?: string | null;
  [k: string]: unknown;
};

export type LdaFiling = {
  filing_uuid: string;
  filing_type: string;
  filing_year: number;
  filing_period?: string;
  income?: string | null;
  expenses?: string | null;
  dt_posted?: string;
  registrant?: { id: number; name?: string };
  client?: { id: number; name?: string };
  lobbying_activities?: readonly LdaActivity[];
  /** uuids of filings this one replaced (set by applyAmendments). */
  amends?: readonly string[];
  [k: string]: unknown;
};

/** Only the filters Phase 0 verified. Unknown filters silently return everything. */
export type LdaFilingQuery = Partial<{
  client_name: string;
  registrant_name: string;
  lobbyist_name: string;
  filing_year: number;
  filing_period: string;
  filing_type: string;
  client_state: string;
  lobbyist_covered_position: string;
  filing_specific_lobbying_issues: string;
  client_id: number;
  registrant_id: number;
  ordering: string;
}>;

type LdaOpts = Pick<GetJsonOpts, "fetchImpl" | "sleepImpl" | "timeoutMs">;

const headers = (): HeadersInit => ({
  Accept: "application/json",
  Authorization: `Token ${process.env.LDA_API_KEY ?? ""}`,
});

type Page = { next?: string | null; results?: readonly LdaFiling[] };

export async function searchFilings(
  q: LdaFilingQuery,
  opts: { maxPages?: number } & LdaOpts = {},
): Promise<SourceResult<LdaFiling>> {
  const { maxPages = DEFAULT_MAX_PAGES, ...httpOpts } = opts;
  const first = new URL("filings/", BASE);
  for (const [k, v] of Object.entries(q)) if (v !== undefined) first.searchParams.set(k, String(v));
  first.searchParams.set("page_size", "25");

  const seen = new Map<string, LdaFiling>();
  let url: URL | null = first;
  let fetchedAt = "";
  for (let page = 0; url && page < maxPages; page++) {
    const r = await getJson("lda", url, { headers: headers() }, httpOpts);
    if (r.status === "could_not_check") return r;
    fetchedAt = r.fetchedAt;
    if (r.status === "ok") {
      const body = r.rows[0] as Page;
      for (const f of body.results ?? []) if (!seen.has(f.filing_uuid)) seen.set(f.filing_uuid, f);
      url = body.next ? new URL(body.next) : null;
      // The key rides in a header; never follow a link to another host with it.
      if (url && url.origin !== new URL(BASE).origin) {
        return { status: "could_not_check", source: "lda", reason: "bad_request" };
      }
    } else url = null;
  }
  if (seen.size === 0) return { status: "none", fetchedAt };
  return { status: "ok", rows: applyAmendments([...seen.values()]), fetchedAt };
}

export async function getFiling(uuid: string, opts: LdaOpts = {}): Promise<SourceResult<LdaFiling>> {
  const r = await getJson("lda", new URL(`filings/${encodeURIComponent(uuid)}/`, BASE), { headers: headers() }, opts);
  if (r.status !== "ok") return r;
  return { status: "ok", rows: [r.rows[0] as LdaFiling], fetchedAt: r.fetchedAt };
}

const REGISTRATION = new Set(["RR", "RA"]);
const isAmendment = (f: LdaFiling) => /A$/.test(f.filing_type) && !REGISTRATION.has(f.filing_type);
const groupKey = (f: LdaFiling) => [f.registrant?.id, f.client?.id, f.filing_year, f.filing_period].join("|");

/**
 * An amendment (1A, Q1A...) replaces the filings it amends: same registrant, client,
 * year and period. Latest dt_posted survives and keeps the replaced uuids in `amends`.
 * Registrations (RR, RA) are a different record and are never replaced.
 */
export function applyAmendments(filings: readonly LdaFiling[]): readonly LdaFiling[] {
  const groups = new Map<string, LdaFiling[]>();
  for (const f of filings) {
    if (REGISTRATION.has(f.filing_type)) continue;
    groups.set(groupKey(f), [...(groups.get(groupKey(f)) ?? []), f]);
  }
  const replaced = new Set<string>();
  const survivors = new Map<string, LdaFiling>();
  for (const g of groups.values()) {
    if (!g.some(isAmendment)) continue;
    const latest = g.reduce((a, b) => ((b.dt_posted ?? "") > (a.dt_posted ?? "") ? b : a));
    const others = g.filter((f) => f !== latest).map((f) => f.filing_uuid);
    others.forEach((u) => replaced.add(u));
    survivors.set(latest.filing_uuid, { ...latest, amends: [...(latest.amends ?? []), ...others] });
  }
  return filings.filter((f) => !replaced.has(f.filing_uuid)).map((f) => survivors.get(f.filing_uuid) ?? f);
}

export type BillRef = { congress: number; type: "s" | "hr" | "sjres" | "hjres"; number: number };

const PREFIX: Record<BillRef["type"], string> = {
  s: "S\\.?\\s*",
  hr: "H\\.?\\s*R\\.?\\s*",
  sjres: "S\\.?\\s*J\\.?\\s*Res\\.?\\s*",
  hjres: "H\\.?\\s*J\\.?\\s*Res\\.?\\s*",
};

/** True when the activity text names this bill's own number and the filing year is in its Congress. */
export function billMatches(filing: LdaFiling, bill: BillRef): boolean {
  const start = 2 * bill.congress + 1787; // 119th: 2025 and 2026
  if (filing.filing_year !== start && filing.filing_year !== start + 1) return false;
  const re = new RegExp(`(?<![A-Za-z])${PREFIX[bill.type]}${bill.number}(?!\\d|,\\d)`, "i");
  return (filing.lobbying_activities ?? []).some((a) => re.test(a.description ?? ""));
}

/** Dollar figure for the whole filing, never for one issue or bill. */
export function amountOf(filing: LdaFiling): { usd: number | null; kind: "income" | "expenses"; label: "whole filing, all issues" } {
  const label = "whole filing, all issues" as const;
  const parse = (v: string | null | undefined) => (v == null || v === "" ? null : Number(v));
  const expenses = parse(filing.expenses);
  if (expenses !== null) return { usd: expenses, kind: "expenses", label };
  return { usd: parse(filing.income), kind: "income", label };
}
