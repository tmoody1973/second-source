import { getJson, type GetJsonOpts } from "./http";
import type { CouldNotCheck, SourceResult, Truncated } from "./result";
import { familyKey } from "@/lib/bill/rank";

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
  client?: { id: number; name?: string; client_self_select?: boolean };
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

const NO_KEY: CouldNotCheck = { status: "could_not_check", source: "lda", reason: "bad_request" };

/** Request headers, or null when no key is configured (we never send an empty token). */
function headers(): HeadersInit | null {
  const key = process.env.LDA_API_KEY;
  return key ? { Accept: "application/json", Authorization: `Token ${key}` } : null;
}

type Page = { count?: number; next?: string | null; results?: readonly LdaFiling[] };
const PAGE_SIZE = 25;
/** Pages of one search read at once (security review minor 2): with the bill search's 6 queries at once, at most 24 requests. */
const PAGE_CONCURRENCY = 4;

export async function searchFilings(
  q: LdaFilingQuery,
  opts: { maxPages?: number } & LdaOpts = {},
): Promise<SourceResult<LdaFiling>> {
  const { maxPages = DEFAULT_MAX_PAGES, ...httpOpts } = opts;
  const h = headers();
  if (!h) return NO_KEY;
  const first = new URL("filings/", BASE);
  for (const [k, v] of Object.entries(q)) if (v !== undefined) first.searchParams.set(k, String(v));
  first.searchParams.set("page_size", String(PAGE_SIZE));
  const get = (url: URL) => getJson("lda", url, { headers: h }, { ...httpOpts, list: true });

  const seen = new Map<string, LdaFiling>();
  let read = 0;
  const keep = (body: Page) => {
    read += body.results?.length ?? 0;
    for (const f of body.results ?? []) if (!seen.has(f.filing_uuid)) seen.set(f.filing_uuid, f);
  };
  const r = await get(first);
  if (r.status === "could_not_check") return r; // nothing read: we do not know
  if (r.status === "none") return { status: "none", fetchedAt: r.fetchedAt };
  const body = r.rows[0] as Page;
  keep(body);
  let fetchedAt = r.fetchedAt;
  let more: boolean;
  // A later page that does not answer stops the search; the pages already read are kept, and the list is marked partial (the
  // CHIPS run, 2026-12-17: one 429 out of dozens of pages used to throw away every page read).
  let busy = false;
  const of = typeof body.count === "number" ? body.count : undefined;
  if (of !== undefined && body.next) {
    // The count (of result rows, which repeat a filing once per matching activity) says how many pages there are: read the rest
    // at once, by number. ponytail: lda.gov's own page numbers, built on our URL, so the key never follows a link to another host.
    const pages = Math.ceil(of / PAGE_SIZE);
    const rest = Array.from({ length: Math.min(pages, maxPages) - 1 }, (_, i) => {
      const u = new URL(first);
      u.searchParams.set("page", String(i + 2));
      return u;
    });
    // Once one page fails, the pages not yet sent are not sent: a busy source is not asked again and again.
    const answers = await inBatches(rest, PAGE_CONCURRENCY, async (u) => {
      if (busy) return null;
      const x = await get(u);
      if (x.status === "could_not_check") busy = true;
      return x;
    });
    for (const x of answers) {
      if (x?.status === "ok") {
        keep(x.rows[0] as Page);
        fetchedAt = x.fetchedAt > fetchedAt ? x.fetchedAt : fetchedAt;
      }
    }
    more = pages > maxPages;
  } else {
    let url: URL | null = body.next ? new URL(body.next) : null;
    for (let page = 1; url && page < maxPages; page++) {
      // The key rides in a header; never follow a link to another host with it.
      if (url.origin !== new URL(BASE).origin) return { status: "could_not_check", source: "lda", reason: "bad_request" };
      const x = await get(url);
      if (x.status === "could_not_check") {
        busy = true;
        break;
      }
      if (x.status === "none") {
        url = null;
        break;
      }
      fetchedAt = x.fetchedAt;
      const b = x.rows[0] as Page;
      keep(b);
      url = b.next ? new URL(b.next) : null;
    }
    if (url && url.origin !== new URL(BASE).origin) return { status: "could_not_check", source: "lda", reason: "bad_request" };
    more = url !== null;
  }
  if (seen.size === 0) return { status: "none", fetchedAt };
  // Pages left unread: the rows are a partial list, and the caller must be able to say so (the S. 1367 bars, 2026-12-17).
  const counts = { read, ...(of !== undefined ? { of } : {}) };
  const truncated: Truncated | null = busy ? { fetched: seen.size, reason: "source_busy", ...counts } : more ? { fetched: seen.size, reason: "page_cap", ...counts } : null;
  return { status: "ok", rows: applyAmendments([...seen.values()]), fetchedAt, ...(truncated ? { truncated } : {}) };
}

export async function getFiling(uuid: string, opts: LdaOpts = {}): Promise<SourceResult<LdaFiling>> {
  const h = headers();
  if (!h) return NO_KEY;
  const r = await getJson("lda", new URL(`filings/${encodeURIComponent(uuid)}/`, BASE), { headers: h }, opts);
  if (r.status !== "ok") return r;
  return { status: "ok", rows: [r.rows[0] as LdaFiling], fetchedAt: r.fetchedAt };
}

// Filing-type codes from GET /constants/filing/filingtypes/ (tests/fixtures/lda/filing-types.json).
// Reports: Q1-Q4, MM (mid-year), YY (year-end). Amendments: 1A-4A, MA, YA.
// Terminations: 1T-4T, MT, YT; termination amendments: 1@-4@, M@, Y@. Registrations: RR, RA.
// Each may carry a trailing Y ("no activity"). Reports group with their amendments, terminations with theirs; the two
// groups never mix, so a termination is never folded into a quarterly report.
const REPORT = /^(?:Q([1-4])|(MM)|(YY))Y?$/;
const AMENDMENT = /^(?:([1-4])A|(M)A|(Y)A)Y?$/;
const TERMINATION = /^([1-4MY])TY?$/;
const TERMINATION_AMENDMENT = /^([1-4MY])@Y?$/;

/** Reporting-period code ("1".."4", "M", "Y"; "T1".."TY" for terminations) and whether it amends; null if none. */
export function reportKind(type: string): { period: string; amendment: boolean } | null {
  const r = REPORT.exec(type);
  if (r) return { period: r[1] ?? (r[2] ? "M" : "Y"), amendment: false };
  const a = AMENDMENT.exec(type);
  if (a) return { period: a[1] ?? a[2] ?? a[3], amendment: true };
  const t = TERMINATION.exec(type) ?? TERMINATION_AMENDMENT.exec(type);
  if (t) return { period: `T${t[1]}`, amendment: type.includes("@") };
  return null;
}

/** Null when the filing cannot be placed with confidence (a missing identity field). */
function groupKey(f: LdaFiling): string | null {
  const kind = reportKind(f.filing_type);
  if (!kind || f.registrant?.id == null || f.client?.id == null || f.filing_year == null || !f.filing_period) return null;
  return [f.registrant.id, f.client.id, f.filing_year, f.filing_period, kind.period].join("|");
}

/**
 * An amendment replaces the report and earlier amendments it amends: same registrant, client,
 * year and period. The latest-posted AMENDMENT survives, even if an original was posted later,
 * and keeps the replaced uuids in `amends`. A termination amendment replaces its termination the same way.
 * Registrations and filings missing an identity field are separate records and pass through unchanged.
 */
export function applyAmendments(filings: readonly LdaFiling[]): readonly LdaFiling[] {
  const groups = new Map<string, LdaFiling[]>();
  for (const f of filings) {
    const k = groupKey(f);
    if (k) groups.set(k, [...(groups.get(k) ?? []), f]);
  }
  const replaced = new Set<string>();
  const survivors = new Map<string, LdaFiling>();
  for (const g of groups.values()) {
    const amendments = g.filter((f) => reportKind(f.filing_type)?.amendment);
    if (amendments.length === 0) continue;
    const latest = amendments.reduce((a, b) => ((b.dt_posted ?? "") > (a.dt_posted ?? "") ? b : a));
    const others = g.filter((f) => f !== latest).map((f) => f.filing_uuid);
    others.forEach((u) => replaced.add(u));
    survivors.set(latest.filing_uuid, { ...latest, amends: [...(latest.amends ?? []), ...others] });
  }
  return filings.filter((f) => !replaced.has(f.filing_uuid)).map((f) => survivors.get(f.filing_uuid) ?? f);
}

/** fn over items, at most `n` at a time, results in the items' order: lda.gov is never sent a burst of requests at once. */
export async function inBatches<T, R>(items: readonly T[], n: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}

/** The report group a filing belongs to, as an lda.gov query: its registrant, client, year and period. Null without them. */
export function groupQuery(f: LdaFiling): LdaFilingQuery | null {
  if (f.registrant?.id == null || f.client?.id == null || f.filing_year == null || !f.filing_period) return null;
  return { registrant_id: f.registrant.id, client_id: f.client.id, filing_year: f.filing_year, filing_period: f.filing_period };
}

/** Congress.gov's bill types, lower case: bills, joint, simple and concurrent resolutions (review I2). */
export const BILL_TYPES = ["s", "hr", "sjres", "hjres", "sres", "hres", "sconres", "hconres"] as const;
export type BillRef = { congress: number; type: (typeof BILL_TYPES)[number]; number: number };

/** A bill box's identifier ("s1367-119", "hconres14-119") as a BillRef; null for anything else. */
const BILL_ID = new RegExp(`^(${BILL_TYPES.join("|")})(\\d+)-(\\d+)$`);
export function parseBillId(identifier: string): BillRef | null {
  const m = BILL_ID.exec(identifier);
  return m ? { type: m[1] as BillRef["type"], number: Number(m[2]), congress: Number(m[3]) } : null;
}

const PREFIX: Record<BillRef["type"], string> = {
  s: "S\\.?\\s*",
  hr: "H\\.?\\s*R\\.?\\s*",
  sjres: "S\\.?\\s*J\\.?\\s*Res\\.?\\s*",
  hjres: "H\\.?\\s*J\\.?\\s*Res\\.?\\s*",
  sres: "S\\.?\\s*Res\\.?\\s*",
  hres: "H\\.?\\s*Res\\.?\\s*",
  sconres: "S\\.?\\s*Con\\.?\\s*Res\\.?\\s*",
  hconres: "H\\.?\\s*Con\\.?\\s*Res\\.?\\s*",
};

/** The Congress a year falls in: 2025 and 2026 are the 119th. Bill numbers start over with each one. */
export const congressOf = (year: number): number => Math.floor((year - 1789) / 2) + 1;
/** The two filing years of a Congress: the 119th is [2025, 2026]. */
export const yearsOf = (congress: number): [number, number] => [2 * congress + 1787, 2 * congress + 1788];
/** "119th", "121st", "112th" */
export const ordinal = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

const LABEL: Record<BillRef["type"], string> = {
  s: "S.", hr: "H.R.", sjres: "S.J.Res.", hjres: "H.J.Res.", sres: "S.Res.", hres: "H.Res.", sconres: "S.Con.Res.", hconres: "H.Con.Res.",
};
/** "S. 1367" */
export const billLabel = (b: Pick<BillRef, "type" | "number">): string => `${LABEL[b.type]} ${b.number}`;

/** lda.gov's phrase search splits on punctuation, so one spelling misses filings (Phase 0 B8): search them all and join. */
export function billSpellings(b: Pick<BillRef, "type" | "number">): string[] {
  const n = b.number;
  const forms: Record<BillRef["type"], string[]> = {
    s: [`S. ${n}`, `S.${n}`, `S ${n}`],
    hr: [`H.R. ${n}`, `H.R.${n}`, `HR ${n}`, `H. R. ${n}`],
    sjres: [`S.J.Res. ${n}`, `S.J. Res. ${n}`, `S.J.Res.${n}`],
    hjres: [`H.J.Res. ${n}`, `H.J. Res. ${n}`, `H.J.Res.${n}`],
    sres: [`S.Res. ${n}`, `S. Res. ${n}`, `S.Res.${n}`],
    hres: [`H.Res. ${n}`, `H. Res. ${n}`, `H.Res.${n}`],
    sconres: [`S.Con.Res. ${n}`, `S. Con. Res. ${n}`, `S.Con.Res.${n}`],
    hconres: [`H.Con.Res. ${n}`, `H. Con. Res. ${n}`, `H.Con.Res.${n}`],
  };
  return forms[b.type].map((f) => `"${f}"`);
}

/**
 * The name an Act goes by ("NO FAKES Act of 2025" -> "NO FAKES Act"), to search for alongside the bill's number: lda.gov's search
 * reads "H.R. 2794/S. 1367" as one word, so no number phrase finds that filing, and the S. 1367 count missed 90 of 271 (2026-12-17).
 * Null for a long title ("A bill to amend ..."), which would match far more than the bill.
 */
export function shortTitle(title: string | undefined): string | null {
  const t = (title ?? "").replace(/\s+of\s+\d{4}\s*$/i, "").trim();
  return t.length > 4 && t.length <= 60 && /\bAct$/.test(t) && !/^(A|An|To)\s/.test(t) ? t : null;
}

// Longest prefix first, so "S.Con.Res." is not read as "S." and "H.Res." not as "H.R.".
export const BILL_IN_TEXT =
  /(?<![A-Za-z])(S\.?\s?J\.?\s?Res\.?|H\.?\s?J\.?\s?Res\.?|S\.?\s?Con\.?\s?Res\.?|H\.?\s?Con\.?\s?Res\.?|S\.?\s?Res\.?|H\.?\s?Res\.?|H\.?\s?R\.?|S\.?)\s*(\d{1,5})(?!\d)/gi;
const typeOf = (prefix: string): BillRef["type"] => {
  const k = prefix.toLowerCase().replace(/[.\s]/g, "");
  return (BILL_TYPES as readonly string[]).includes(k) ? (k as BillRef["type"]) : "s";
};

/** The bill numbers a piece of text names, in order, once each, with no Congress: "S. 1367 / H.R. 2794" gives two. */
export function billsIn(text: string): Pick<BillRef, "type" | "number">[] {
  const out = new Map<string, Pick<BillRef, "type" | "number">>();
  for (const m of text.matchAll(BILL_IN_TEXT)) {
    const b = { type: typeOf(m[1] ?? ""), number: Number(m[2]) };
    out.set(`${b.type}${b.number}`, b);
  }
  return [...out.values()];
}

/** The text with its bill numbers taken out: what is left can be read for a year without reading "H.R. 2025" as one. */
export const withoutBills = (text: string): string => text.replace(BILL_IN_TEXT, " ");

/** True when the text is bill numbers and nothing else (quotes, slashes, commas, "and"). */
export const onlyBills = (text: string): boolean => billsIn(text).length > 0 && /^[\s\p{P}]*$/u.test(withoutBills(text).replace(/\band\b/gi, ""));

/** What the bill's own Congress.gov record says, for the checks a number alone cannot make. `titles`: every title the bill has
 * carried (H.R. 4346 of the 117th is also the "CHIPS Act of 2022" and the "Supreme Court Security Funding Act of 2022"). */
export type BillFacts = { readonly title?: string | null; readonly titles?: readonly string[]; readonly introducedDate?: string | null };
/** match: the filing names this bill. near: it names the number, but its text ties it to another Act, a law or a Congress
 * (drawn dashed, never counted). no: the number is not there, the year is outside the Congress, or the filing's period ended
 * before the bill was introduced. */
export type BillMatch = { tier: "match" } | { tier: "near"; why: string } | { tier: "no" };

// The last day each period covers. ponytail: a period lda.gov does not name here counts as the whole year, so no date check drops it.
const PERIOD_END: Record<string, string> = {
  first_quarter: "03-31", second_quarter: "06-30", mid_year: "06-30", third_quarter: "09-30", fourth_quarter: "12-31", year_end: "12-31",
};
const periodEnd = (f: LdaFiling): string => `${f.filing_year}-${PERIOD_END[f.filing_period ?? ""] ?? "12-31"}`;

// An Act's name: up to six capitalized words (one may be in brackets, "(CHIPS)"), joined by small words, then "Act".
const ACT = /((?:\(?[\p{Lu}\d][\p{L}\d'’&+.-]*\)?\s+(?:(?:and|of|for|the|to|in|on|&)\s+)*){1,6})Act\b/u;
const LAW = /\b(?:P\.\s?L\.|Pub(?:lic|\.)\s+L(?:aw|\.))\s*(?:No[.:]?\s*)?(\d{2,3})?/i;
const CONGRESS = /\b(\d{2,3})(?:st|nd|rd|th)\s+Congress\b/i;
const word = (s: string): string => s.toLowerCase().replace(/[^\p{L}\d]/gu, "");
const SMALL = new Set(["and", "of", "for", "the", "to", "in", "on", "a", "an"]);
const nameWords = (s: string): string[] => s.split(/\s+/).map(word).filter((w) => w !== "" && !SMALL.has(w));

/** An Act's name as words, without "Act" or its year: "CHIPS Act of 2022" and "Legislative Branch Appropriations Act, 2022"
 * become ["chips"] and ["legislative", "branch", "appropriations"]. Null for a title that is not an Act's name. */
function actName(title: string): string[] | null {
  const t = title.replace(/[\s,]*(?:of\s+)?\d{4}\s*$/i, "").trim();
  if (!/\bAct$/i.test(t)) return null;
  const w = nameWords(t.replace(/\bAct$/i, ""));
  return w.length > 0 ? w : null;
}
const endsWith = (a: readonly string[], b: readonly string[]): boolean => b.length <= a.length && b.every((w, i) => a[a.length - b.length + i] === w);
/** The name written is one of the bill's: one ends the other, since the text may carry a word before the name ("Senate CHIPS")
 * or shorten it ("Science Act"). */
const oneOf = (written: readonly string[], names: readonly (readonly string[])[]): boolean => names.some((n) => endsWith(written, n) || endsWith(n, written));

/** Why the text around one mention of the number ties it to something else, or null. `before` and `after` stop at a ";", a line
 * break or another bill's number, so a list's next entry is not read as this one's. */
function tiedElsewhere(before: string, after: string, bill: BillRef, facts: BillFacts | undefined): string | null {
  for (const part of [before, after]) {
    const law = LAW.exec(part);
    if (law && Number(law[1]) !== bill.congress) return `names ${law[0].trim()}, a law, next to the number`;
    const c = CONGRESS.exec(part);
    if (c && Number(c[1]) !== bill.congress) return `names the ${c[0]} next to the number`;
  }
  const all = new Set([...(facts?.titles ?? []), ...(facts?.title ? [facts.title] : [])]);
  const names = [...all].flatMap((t) => {
    const n = actName(t);
    return n ? [n] : [];
  });
  if (names.length === 0) return null;
  // The first Act after the number, and one written just before it ("CHIPS and Science Act (H.R. 4346)"). Either may be its
  // name: a list can run "name, number, name, number". Tied elsewhere only when there is a name and none is the bill's.
  const after1 = ACT.exec(after);
  const before1 = /Act(?:\s+of\s+\d{4})?[\s,:(–—-]*$/.test(before) ? [...before.matchAll(new RegExp(ACT.source, "gu"))].at(-1) ?? null : null;
  const written = [after1, before1].flatMap((m) => (m ? [{ text: m[0].trim(), words: nameWords(m[1] ?? "") }] : [])).filter((x) => x.words.length > 0);
  if (written.length === 0 || written.some((x) => oneOf(x.words, names))) return null;
  return `names the ${written[0]?.text} next to the number, not one of this bill's titles`;
}

/** Whether the filing names this bill: its own number in an activity, in a filing year of its Congress, checked against the
 * bill's own record when `facts` is given (review C1: a Q1 2025 filing cannot be about S. 1367, introduced 2025-04-09). */
export function billMatch(filing: LdaFiling, bill: BillRef, facts?: BillFacts): BillMatch {
  const [start] = yearsOf(bill.congress);
  if (filing.filing_year !== start && filing.filing_year !== start + 1) return { tier: "no" };
  if (facts?.introducedDate && periodEnd(filing) < facts.introducedDate.slice(0, 10)) return { tier: "no" };
  const re = new RegExp(`(?<![A-Za-z]\\.?)${PREFIX[bill.type]}${bill.number}(?!\\d|,\\s*\\d)`, "gi");
  let near: string | null = null;
  for (const a of filing.lobbying_activities ?? []) {
    const text = a.description ?? "";
    for (const m of text.matchAll(re)) {
      const [i, j] = [m.index ?? 0, (m.index ?? 0) + m[0].length];
      const before = text.slice(Math.max(0, i - 120), i).split(/[;\n]/).at(-1) ?? "";
      const cutBefore = [...before.matchAll(BILL_IN_TEXT)].at(-1);
      const b = cutBefore ? before.slice((cutBefore.index ?? 0) + cutBefore[0].length) : before;
      const after = text.slice(j, j + 160).split(/[;\n]/)[0] ?? "";
      const next = new RegExp(BILL_IN_TEXT.source, "i").exec(after);
      const why = tiedElsewhere(b, next ? after.slice(0, next.index) : after, bill, facts);
      if (why === null) return { tier: "match" };
      near ??= why;
    }
  }
  return near === null ? { tier: "no" } : { tier: "near", why: near };
}

/** Every title the bill's record gives, its display title included. */
export const billTitles = (f: BillFacts | null | undefined): string[] => [...new Set([...(f?.titles ?? []), ...(f?.title ? [f.title] : [])])];

/** Words for a phrase test: lower case, "&" as "and", punctuation as spaces, padded so a match is whole words only. */
const phraseWords = (s: string): string => ` ${s.toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\d]+/gu, " ").trim()} `;

/** A bill's titles as a filing may write them: each without a trailing year or full stop ("CHIPS Act of 2022" -> "chips act"). */
export const titlePhrases = (titles: readonly string[]): string[] =>
  [...new Set(titles.map((t) => phraseWords(t.replace(/\.\s*$/, "").replace(/[\s,]*(?:of\s+)?\d{4}\s*$/i, "")).trim()))].filter((t) => t !== "");

/**
 * Ruling 1 (2026-12-18): one of the filing's activities names the bill by its number AND by one of its titles, in that same
 * activity's text. `titles`: the bill's Congress.gov titles (popular, short, official). A whole-word phrase test, nothing fuzzy:
 * "CHIPS and Sciences Act" is not "CHIPS and Science Act".
 */
export function namesNumberAndTitle(filing: LdaFiling, bill: BillRef, titles: readonly string[]): boolean {
  const phrases = titlePhrases(titles).map((t) => ` ${t} `);
  if (phrases.length === 0) return false;
  const number = new RegExp(`(?<![A-Za-z]\\.?)${PREFIX[bill.type]}${bill.number}(?!\\d|,\\s*\\d)`, "i");
  return (filing.lobbying_activities ?? []).some((a) => {
    const text = a.description ?? "";
    return number.test(text) && phrases.some((p) => phraseWords(text).includes(p));
  });
}

/** True when the filing names this bill (billMatch's "match"): what may draw a solid line and count in a bill's bars. */
export const billMatches = (filing: LdaFiling, bill: BillRef, facts?: BillFacts): boolean => billMatch(filing, bill, facts).tier === "match";

/** Dollar figure for the whole filing, never for one issue or bill. */
export function amountOf(filing: LdaFiling): { usd: number | null; kind: "income" | "expenses"; label: "whole filing, all issues" } {
  const label = "whole filing, all issues" as const;
  const parse = (v: string | null | undefined) => (v == null || v === "" ? null : Number(v));
  const expenses = parse(filing.expenses);
  if (expenses !== null) return { usd: expenses, kind: "expenses", label };
  return { usd: parse(filing.income), kind: "income", label };
}

// ---- LD-203 contribution reports and the lobbyists a client's LD-2 forms name (the committee-money task, decision 053) ----

type LdaPerson = { id: number; first_name?: string | null; middle_name?: string | null; last_name?: string | null };
const personName = (p: LdaPerson): string => [p.first_name, p.last_name].filter((x) => x && x.trim() !== "").join(" ").trim();

type RawItem = { contribution_type?: string; contribution_type_display?: string; contributor_name?: string; payee_name?: string; honoree_name?: string; amount?: string | number; date?: string | null };
type RawReport = {
  filing_uuid: string;
  filing_type: string;
  filing_year: number;
  filing_period?: string;
  dt_posted?: string;
  filing_document_url?: string | null;
  registrant?: { id: number; name?: string } | null;
  lobbyist?: LdaPerson | null;
  /** The PAC names the filer lists, as typed (plain strings; lda.gov carries no FEC id). */
  pacs?: readonly unknown[];
  contribution_items?: readonly RawItem[];
};

/** One line of an LD-203 report: a gift the lobbyist reported, with the report it is on. The recipient is a NAME on the form
 *  (payee committee, honoree), never an identifier. */
export type LdaContributionItem = {
  filing_uuid: string;
  filing_type: string;
  filing_year: number;
  filing_period: string | null;
  dt_posted: string | null;
  filing_document_url: string | null;
  registrant: { id: number; name: string } | null;
  lobbyist: { id: number; name: string };
  /** lda.gov's code: "feca" (a campaign contribution under FECA), "he", "me", "ple", "pic". */
  contribution_type: string | null;
  /** lda.gov's own name for the type ("FECA", "Honorary Expenses", "Meeting Expenses"). */
  contribution_type_display: string | null;
  /** "SELF" when the lobbyist gave; otherwise the name the form gives. */
  contributor_name: string | null;
  payee_name: string | null;
  honoree_name: string | null;
  amount: number;
  date: string | null;
  /** uuids of the reports this one's amendment replaced. */
  amends?: readonly string[];
};

const nonEmpty = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

/**
 * An LD-203 amendment (MA, YA) replaces the report of the same lobbyist, registrant, year and half-year; the latest-posted
 * amendment survives and keeps the replaced uuids. The LD-203 twin of applyAmendments, which needs a client id these reports lack.
 */
function applyReportAmendments(reports: readonly RawReport[]): readonly (RawReport & { amends?: string[] })[] {
  const key = (f: RawReport) => {
    const k = reportKind(f.filing_type);
    return k && f.lobbyist?.id != null && f.filing_year != null ? [f.registrant?.id ?? "", f.lobbyist.id, f.filing_year, k.period].join("|") : null;
  };
  const groups = new Map<string, RawReport[]>();
  for (const f of reports) {
    const k = key(f);
    if (k) groups.set(k, [...(groups.get(k) ?? []), f]);
  }
  const replaced = new Set<string>();
  const survivors = new Map<string, RawReport & { amends?: string[] }>();
  for (const g of groups.values()) {
    const amendments = g.filter((f) => reportKind(f.filing_type)?.amendment);
    if (amendments.length === 0) continue;
    const latest = amendments.reduce((a, b) => ((b.dt_posted ?? "") > (a.dt_posted ?? "") ? b : a));
    const others = g.filter((f) => f !== latest).map((f) => f.filing_uuid);
    others.forEach((u) => replaced.add(u));
    survivors.set(latest.filing_uuid, { ...latest, amends: others });
  }
  return reports.filter((f) => !replaced.has(f.filing_uuid)).map((f) => survivors.get(f.filing_uuid) ?? f);
}

function toItems(f: RawReport & { amends?: string[] }): LdaContributionItem[] {
  if (!f.lobbyist) return [];
  const base = {
    filing_uuid: f.filing_uuid,
    filing_type: f.filing_type,
    filing_year: f.filing_year,
    filing_period: f.filing_period ?? null,
    dt_posted: f.dt_posted ?? null,
    filing_document_url: nonEmpty(f.filing_document_url),
    registrant: f.registrant ? { id: f.registrant.id, name: f.registrant.name ?? "" } : null,
    lobbyist: { id: f.lobbyist.id, name: personName(f.lobbyist) },
    ...(f.amends && f.amends.length > 0 ? { amends: f.amends } : {}),
  };
  return (f.contribution_items ?? []).flatMap((i) => {
    const amount = typeof i.amount === "number" ? i.amount : nonEmpty(i.amount) ? Number(i.amount) : NaN;
    if (!Number.isFinite(amount)) return []; // a line that cannot be summed is dropped, never guessed
    return [{
      ...base,
      contribution_type: nonEmpty(i.contribution_type),
      contribution_type_display: nonEmpty(i.contribution_type_display),
      contributor_name: nonEmpty(i.contributor_name),
      payee_name: nonEmpty(i.payee_name),
      honoree_name: nonEmpty(i.honoree_name),
      amount,
      date: nonEmpty(i.date),
    }];
  });
}

/** Every page of one lda.gov list, by its `next` links, never off lda.gov's host. */
async function readAll<T>(first: URL, h: HeadersInit, opts: LdaOpts, maxPages = DEFAULT_MAX_PAGES): Promise<SourceResult<T>> {
  const out: T[] = [];
  let url: URL | null = first;
  let fetchedAt = "";
  for (let page = 0; url && page < maxPages; page++) {
    if (url.origin !== new URL(BASE).origin) return { status: "could_not_check", source: "lda", reason: "bad_request" };
    const r = await getJson("lda", url, { headers: h }, { ...opts, list: true });
    if (r.status === "could_not_check") return r;
    fetchedAt = r.fetchedAt;
    if (r.status === "none") break;
    const body = r.rows[0] as { next?: string | null; results: T[] };
    out.push(...body.results);
    url = body.next ? new URL(body.next) : null;
  }
  if (url && url.origin !== new URL(BASE).origin) return { status: "could_not_check", source: "lda", reason: "bad_request" };
  if (out.length === 0) return { status: "none", fetchedAt };
  return { status: "ok", rows: out, fetchedAt, ...(url ? { truncated: { fetched: out.length, reason: "page_cap" as const } } : {}) };
}

/** One of a company's OWN LD-203 reports (filed by the organization, not a lobbyist), with the PAC names it lists as typed. */
export type OwnContributionReport = {
  filing_uuid: string;
  filing_type: string;
  filing_year: number;
  filing_period: string | null;
  dt_posted: string | null;
  url: string | null;
  registrant: { id: number; name: string };
  pacs: readonly string[];
};

/**
 * The company's own LD-203 reports for these filing years (/contributions/, registrant_name search with lobbyist_exclude=true:
 * only the organization's reports). The search is by substring, so only registrants whose name is one of `companyNames`
 * (isCompany) are kept. The `pacs` list is free text, so what it holds is a NAME (rule 3): evidence for a person, never a link.
 * Reports are not amendment-collapsed (no lobbyist id to group on); each is listed with its own uuid. Could not check when a year fails.
 */
export async function getOwnContributionReports(companyNames: readonly string[], years: readonly number[], opts: LdaOpts = {}): Promise<SourceResult<OwnContributionReport>> {
  const h = headers();
  if (!h) return NO_KEY;
  const search = [...companyNames].sort((a, b) => a.length - b.length)[0];
  if (!search) return { status: "none", fetchedAt: new Date().toISOString() };
  const rows: OwnContributionReport[] = [];
  let fetchedAt = "";
  let truncated = false;
  for (const y of years) {
    const u = new URL("contributions/", BASE);
    u.searchParams.set("registrant_name", search);
    u.searchParams.set("lobbyist_exclude", "true");
    u.searchParams.set("filing_year", String(y));
    u.searchParams.set("page_size", String(PAGE_SIZE));
    const r = await readAll<RawReport>(u, h, opts);
    if (r.status === "could_not_check") return r;
    fetchedAt = r.fetchedAt > fetchedAt ? r.fetchedAt : fetchedAt;
    if (r.status !== "ok") continue;
    truncated ||= Boolean(r.truncated);
    for (const f of r.rows) {
      if (!f.registrant?.name || !isCompany(f.registrant.name, companyNames)) continue;
      rows.push({
        filing_uuid: f.filing_uuid, filing_type: f.filing_type, filing_year: f.filing_year,
        filing_period: nonEmpty(f.filing_period), dt_posted: nonEmpty(f.dt_posted), url: nonEmpty(f.filing_document_url),
        registrant: { id: f.registrant.id, name: f.registrant.name },
        pacs: (f.pacs ?? []).filter((p): p is string => typeof p === "string" && p.trim() !== ""),
      });
    }
  }
  if (rows.length === 0) return { status: "none", fetchedAt };
  return { status: "ok", rows, fetchedAt, ...(truncated ? { truncated: { fetched: rows.length, reason: "page_cap" as const } } : {}) };
}

/**
 * The lobbyist's LD-203 reports for these filing years (lda.gov /contributions/, by lobbyist_id: exact, a shared id), their
 * amendments applied, as one row per contribution item. Could not check when any year does not answer.
 */
export async function getContributionsByLobbyist(lobbyistId: number, years: readonly number[], opts: LdaOpts = {}): Promise<SourceResult<LdaContributionItem>> {
  const h = headers();
  if (!h) return NO_KEY;
  const reports: RawReport[] = [];
  let fetchedAt = "";
  let truncated = false;
  for (const y of years) {
    const u = new URL("contributions/", BASE);
    u.searchParams.set("lobbyist_id", String(lobbyistId));
    u.searchParams.set("filing_year", String(y));
    u.searchParams.set("page_size", String(PAGE_SIZE));
    const r = await readAll<RawReport>(u, h, opts);
    if (r.status === "could_not_check") return r;
    fetchedAt = r.fetchedAt > fetchedAt ? r.fetchedAt : fetchedAt;
    if (r.status === "ok") {
      reports.push(...r.rows);
      truncated ||= Boolean(r.truncated);
    }
  }
  const rows = applyReportAmendments(reports).flatMap(toItems);
  if (rows.length === 0) return { status: "none", fetchedAt };
  return { status: "ok", rows, fetchedAt, ...(truncated ? { truncated: { fetched: rows.length, reason: "page_cap" as const } } : {}) };
}

/** A lobbyist named on a client's LD-2 forms. `id` is lda.gov's lobbyist id: the shared identifier that ties this person to
 *  their own LD-203 reports. Names are as the forms write them, for reading only. */
export type ClientLobbyist = {
  id: number;
  name: string;
  /** The first quarter a form for this client names them, "2026-Q1"; `firstNamedOn` is that quarter's first day. */
  firstQuarterNamed: string;
  firstNamedOn: string;
  forms: readonly { filing_uuid: string; filing_type: string; filing_year: number; filing_period: string | null; client: { id: number; name: string }; registrant: { id: number; name: string } | null }[];
  /** The client record names (spellings) on those forms, as filed; never merged into one. */
  clientNames: readonly string[];
};

const QUARTER: Record<string, number> = { first_quarter: 1, second_quarter: 2, mid_year: 2, third_quarter: 3, fourth_quarter: 4, year_end: 4 };

/** A client record the substring search returned whose name is not the company's: listed, its lobbyists never counted.
 *  `forms`: how many forms (by filing uuid) lda.gov returned for it in the years read; absent when not known. */
export type NearClient = { id: number; name: string; forms?: number };
export type ClientForms = SourceResult<ClientLobbyist> & { nearClients: readonly NearClient[] };

const plainName = (s: string): string => s.toUpperCase().replace(/[^\p{L}\d]+/gu, " ").trim();

/** The client record is the company's: its name equals one of the company's names, as written (case and punctuation aside) or
 *  by name family (familyKey, lib/bill/rank.ts). Nothing looser: "AQUIA GROUP ON BEHALF OF ANTHROPIC, PBC" is not "Anthropic". */
export const isCompany = (clientName: string, companyNames: readonly string[]): boolean =>
  companyNames.some((n) => plainName(n) === plainName(clientName) || familyKey(n) === familyKey(clientName));

/**
 * Every lobbyist id on the company's LD-2 forms (registrations and reports, amendments applied) for these filing years. lda.gov's
 * client_name search is by substring, so the forms are grouped by client id, and only client records whose name is one of
 * `companyNames` (isCompany) count; every other client returned is in `nearClients`, and its lobbyists are in no list.
 */
export async function lobbyistsOnClientForms(
  q: { search: string; companyNames: readonly string[]; clientIds?: readonly number[] },
  years: readonly number[],
  opts: LdaOpts = {},
): Promise<ClientForms> {
  const filings: LdaFiling[] = [];
  let fetchedAt = "";
  let truncated: Truncated | undefined;
  for (const y of years) {
    const r = await searchFilings({ client_name: q.search, filing_year: y }, opts);
    if (r.status === "could_not_check") return { ...r, nearClients: [] };
    fetchedAt = r.fetchedAt > fetchedAt ? r.fetchedAt : fetchedAt;
    if (r.status === "ok") {
      filings.push(...r.rows);
      truncated ??= r.truncated;
    }
  }
  const near = new Map<number, { id: number; name: string; forms: Set<string> }>();
  const confirmed = new Set(q.clientIds ?? []); // client records a person confirmed by their lda.gov id (decision 067)
  const by = new Map<number, { id: number; name: string; first: [number, number]; forms: Map<string, ClientLobbyist["forms"][number]>; clientNames: Set<string> }>();
  for (const f of filings) { // searchFilings has applied the amendments
    const client = { id: f.client?.id ?? 0, name: f.client?.name ?? "" };
    if (!isCompany(client.name, q.companyNames) && !confirmed.has(client.id)) {
      const had = near.get(client.id) ?? { ...client, forms: new Set<string>() };
      near.set(client.id, { ...had, forms: new Set([...had.forms, f.filing_uuid]) });
      continue;
    }
    const q4 = QUARTER[f.filing_period ?? ""];
    for (const a of f.lobbying_activities ?? []) {
      for (const l of (a.lobbyists as readonly { lobbyist?: LdaPerson }[] | undefined) ?? []) {
        const p = l.lobbyist;
        if (p?.id == null) continue;
        const at: [number, number] = [f.filing_year, q4 ?? 1]; // ponytail: a period lda.gov does not name counts as the year's start
        const cur = by.get(p.id) ?? { id: p.id, name: personName(p), first: at, forms: new Map(), clientNames: new Set<string>() };
        if (at[0] < cur.first[0] || (at[0] === cur.first[0] && at[1] < cur.first[1])) cur.first = at;
        cur.forms.set(f.filing_uuid, {
          filing_uuid: f.filing_uuid, filing_type: f.filing_type, filing_year: f.filing_year, filing_period: f.filing_period ?? null, client,
          registrant: f.registrant ? { id: f.registrant.id, name: f.registrant.name ?? "" } : null,
        });
        if (client.name) cur.clientNames.add(client.name);
        by.set(p.id, cur);
      }
    }
  }
  const nearClients: NearClient[] = [...near.values()].sort((a, b) => a.id - b.id).map((c) => ({ id: c.id, name: c.name, forms: c.forms.size }));
  if (by.size === 0) return { status: "none", fetchedAt, nearClients };
  const rows: ClientLobbyist[] = [...by.values()].map((x) => ({
    id: x.id,
    name: x.name,
    firstQuarterNamed: `${x.first[0]}-Q${x.first[1]}`,
    firstNamedOn: `${x.first[0]}-${String((x.first[1] - 1) * 3 + 1).padStart(2, "0")}-01`,
    forms: [...x.forms.values()],
    clientNames: [...x.clientNames].sort(),
  }));
  return { status: "ok", rows, fetchedAt, nearClients, ...(truncated ? { truncated } : {}) };
}
