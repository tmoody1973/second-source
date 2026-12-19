// What each eve tool does, as plain functions over the shared lib/ code. agent/tools/*.ts wrap these with a description and a
// zod input schema; tests call them with fake sources. Every tool writes the records it fetched to the cache (lib/records/cache)
// and hands the model each one with its ref, so a MapLink can cite it. A source that did not answer comes back as
// could_not_check, never as an empty list (data rule 1).
import type { Db } from "@/lib/db/client";
import type { RecordRef } from "@/lib/domain";
import { ldaPrintUrl } from "@/lib/hunts/common";
import { cached, refFor, type Progress, type SourceRecord } from "@/lib/records/cache";
import type { CongressBill, CongressBillRef } from "@/lib/sources/congress";
import type { FecReceipt } from "@/lib/sources/fec";
import { billNodeId } from "@/lib/map/bill-node";
import { applyAmendments, billLabel, billTitles, namesNumberAndTitle, groupQuery, inBatches, reportKind, billMatch, billsIn, billSpellings, congressOf, onlyBills, ordinal, shortTitle, yearsOf, type BillFacts, type BillMatch, type BillRef, type LdaFiling, type LdaFilingQuery } from "@/lib/sources/lda";
import type { Legislator, memberMoneyStatus } from "@/lib/sources/legislators";
import type { PartRead, SourceName, SourceResult, Truncated } from "@/lib/sources/result";
import { FAMILY_MAX, rankForMap } from "@/lib/bill/rank";
import { factRows } from "@/lib/panel/rows";

export type ToolSources = {
  /** `maxPages` raises the deps' page cap for one search; a bill search reads every page. */
  searchFilings: (q: LdaFilingQuery, o?: { maxPages?: number }) => Promise<SourceResult<LdaFiling>>;
  getFiling: (uuid: string) => Promise<SourceResult<LdaFiling>>;
  getBill: (b: CongressBillRef) => Promise<SourceResult<CongressBill>>;
  getReceipts: (q: { committeeIds: readonly string[]; twoYearPeriod: number }) => Promise<SourceResult<FecReceipt>>;
};
/** `busyKeepMs`: how long a list lda.gov was too busy to finish is served from the cache; 0 reads it again (the card's Try again).
 *  `budgetMs`: how long a bill search may take before it answers with what it has read so far (the agent's, decision 040).
 *  `onRead`: hears the filings a bill search has read so far that its finished list would count, each time it saves them (Task 12). */
export type ToolDeps = { db: Db; sources: ToolSources; now?: () => string; maxAgeHours?: number; busyKeepMs?: number; budgetMs?: number; onRead?: (filings: readonly LdaFiling[]) => void };

export type CouldNotCheckResult = { status: "could_not_check"; source: SourceName; reason: string; retryAfterSec?: number };
export type ToolResult<T> =
  | { status: "ok"; source: SourceName; fetchedAt: string; records: readonly T[]; truncated?: boolean }
  | { status: "none"; source: SourceName; fetchedAt: string }
  | CouldNotCheckResult;

const MAX_AGE_HOURS = 24;
const TEXT_CAP = 700;
const nowIso = (d: ToolDeps): string => (d.now ?? (() => new Date().toISOString()))();
const cap = (s: unknown): string => (typeof s === "string" ? s.slice(0, TEXT_CAP) : "");

/** Runs one source call through the record cache and shapes the answer the model sees. */
async function through<T, V>(
  d: ToolDeps,
  source: SourceName,
  key: { source: SourceName; query: string },
  fetcher: () => Promise<SourceResult<T>>,
  toRecord: (row: T) => SourceRecord,
  view: (row: T, ref: RecordRef) => V,
): Promise<ToolResult<V>> {
  return shaped(await cached(d.db, key, fetcher, toRecord, d.maxAgeHours ?? MAX_AGE_HOURS, d.busyKeepMs), source, toRecord, view);
}

/** A cached source answer as the model sees it. */
function shaped<T, V>(r: SourceResult<T>, source: SourceName, toRecord: (row: T) => SourceRecord, view: (row: T, ref: RecordRef) => V): ToolResult<V> {
  if (r.status === "could_not_check") {
    return { status: "could_not_check", source: r.source, reason: r.reason, ...(r.retryAfterSec !== undefined ? { retryAfterSec: r.retryAfterSec } : {}) };
  }
  if (r.status === "none") return { status: "none", source, fetchedAt: r.fetchedAt };
  return { status: "ok", source, fetchedAt: r.fetchedAt, records: r.rows.map((x) => view(x, toRecord(x).ref)), ...(r.truncated ? { truncated: true } : {}) };
}

// ---- lobbying filings ----
type Filing = LdaFiling & { filing_document_url?: string | null };
export const filingRecord = (d: ToolDeps) => (f: LdaFiling): SourceRecord => {
  const url = (f as Filing).filing_document_url || ldaPrintUrl(f.filing_uuid);
  return { ref: refFor("lda", f.filing_uuid), source: "lda", nativeId: f.filing_uuid, url, fetchedAt: nowIso(d), payload: f };
};

type Lobbyist = { id?: number; first_name?: string; last_name?: string };
/** The parts of a filing the model needs to write nodes and links: who, when, how much, what it says, and its ref. */
export function filingView(f: LdaFiling, ref: RecordRef) {
  return {
    ref,
    filingType: f.filing_type,
    year: f.filing_year,
    period: f.filing_period,
    posted: f.dt_posted,
    registrant: f.registrant ? { id: f.registrant.id, name: f.registrant.name } : null,
    client: f.client ? { id: f.client.id, name: f.client.name } : null,
    income: f.income ?? null,
    expenses: f.expenses ?? null,
    amountNote: "whole filing, all issues",
    activities: (f.lobbying_activities ?? []).map((a) => ({
      issueCode: a.general_issue_code,
      description: cap(a.description),
      lobbyists: ((a as { lobbyists?: { lobbyist?: Lobbyist }[] }).lobbyists ?? []).flatMap((l) =>
        l.lobbyist?.id !== undefined ? [{ id: l.lobbyist.id, name: `${l.lobbyist.first_name ?? ""} ${l.lobbyist.last_name ?? ""}`.trim() }] : [],
      ),
    })),
  };
}

export async function searchLobbying(q: LdaFilingQuery, d: ToolDeps) {
  // An unfiltered search would page through the whole register; ask for a name, year, id or topic instead.
  if (!Object.values(q).some((v) => v !== undefined && String(v).trim() !== "")) throw new Error("search_lobbying needs at least one filter (a name, year, id or topic)");
  const issues = q.filing_specific_lobbying_issues;
  if (issues !== undefined && onlyBills(issues)) return searchBills(billsIn(issues), q, d);
  const record = filingRecord(d);
  return through(d, "lda", { source: "lda", query: JSON.stringify(q) }, () => d.sources.searchFilings(q), record, filingView);
}

/** At most this many filings reach the model: the ranked clients' forms (ruling 2); the cache keeps them all for the bill's panel. */
export const MAX_BILL_FILINGS = 40;
const postedDesc = (a: LdaFiling, b: LdaFiling): number => String(b.dt_posted ?? "").localeCompare(String(a.dt_posted ?? "")) || a.filing_uuid.localeCompare(b.filing_uuid);

/** Pages a bill search reads per phrase and year: 25 rows a page. lda.gov allows 120 requests a minute and the
 * shared limiter waits rather than fail. A query with more is marked partial, never passed off as whole. */
export const BILL_MAX_PAGES = 40; // 1,000 results: H.R. 4346's "H.R. 4346" in 2022 alone lists 508, and "CHIPS and Science Act" 984
/** lda.gov requests in flight at once for one bill (security review minor: a cold panel sent about 160 together). */
export const LDA_CONCURRENCY = 6;

/** A bill's Congress.gov record, read through the cache under get_bill's key; null when there is none. */
async function factsOf(b: BillRef, d: ToolDeps): Promise<CongressBill | null> {
  try {
    const read = (age: number) => cached(d.db, billCacheKey(b), () => d.sources.getBill(b), billRecord(d), age);
    let r = await read(d.maxAgeHours ?? MAX_AGE_HOURS);
    // A record cached before titles were kept is read again: each filing is checked against every title the bill has carried.
    if (r.status === "ok" && r.rows[0]?.titles === undefined) r = await read(0);
    return r.status === "ok" ? (r.rows[0] ?? null) : null;
  } catch {
    return null; // no record: the number spellings are still searched, and `searched` says so
  }
}

/** `near`: filings that name the number but whose text ties it to another Act, a law or a Congress (review C1). They are not
 * the bill's filings: never counted, never solid. */
export type BillFilings = { readonly searched: readonly string[]; readonly result: SourceResult<LdaFiling>; readonly near: readonly { filing: LdaFiling; why: string }[] };

/**
 * The filings that name these bills in one Congress: each bill in every spelling and by its short title, in both of the
 * Congress's years, every page, joined by filing_uuid, kept when billMatch finds the bill's own number in an activity,
 * with amendments applied. Read through the record cache. Then each is checked against its bill's own record (review C1):
 * a filing whose period ended before the bill was introduced is left out, and one whose text ties the number to another Act
 * is a near match. `searched` is every phrase sent to lda.gov; `truncated` when any query hit the page cap: the list is
 * partial. `records` skips the Congress.gov read when the caller already has them.
 * The key starts "bills-newest": "bills-all" lists were read oldest first, and the older bills/ key two pages a query.
 */
export async function billFilings(bills: readonly BillRef[], d: ToolDeps, records?: readonly (BillFacts | null)[]): Promise<BillFilings> {
  const congress = bills[0]?.congress;
  if (congress === undefined || bills.some((b) => b.congress !== congress)) throw new Error("billFilings takes bills of one Congress");
  const facts = records ?? (await Promise.all(bills.map((b) => factsOf(b, d))));
  const named = [...new Set(facts.map((f) => shortTitle(f?.title ?? undefined)).filter((t): t is string => !!t))];
  const numbers = bills.flatMap(billSpellings);
  const titles = named.map((t) => JSON.stringify(t));
  const searched = [...numbers, ...titles];
  // The later year first, whole, and lda.gov's newest filings first within each search (Job C; ruling 1, 2026-12-18): a read
  // lda.gov cuts short holds the newest year's newest filings. Sending both years side by side put four 2021 searches ahead of
  // most 2022 pages (live, H.R. 4346, ten requests: 35 of 116 forms kept were 2021's). lda.gov orders filings by dt_posted only.
  const years = [...yearsOf(congress)].reverse();
  const asQueries = (phrases: readonly string[], filing_year: number): LdaFilingQuery[] =>
    phrases.map((p) => ({ filing_specific_lobbying_issues: p, filing_year, ordering: NEWEST_FIRST }));
  const keptOf = (answers: readonly (SourceResult<LdaFiling> | null)[]) => {
    const joined = new Map<string, LdaFiling>();
    for (const a of answers) if (a?.status === "ok") for (const f of a.rows) if (bills.some((b) => billMatch(f, b).tier !== "no")) joined.set(f.filing_uuid, f);
    return joined;
  };
  const fetcher = async (progress: Progress<LdaFiling>): Promise<SourceResult<LdaFiling>> => {
    // Once one search gets no answer, the ones not yet sent are not sent: lda.gov is busy, and asking again and again only
    // lengthens its wait. Each search that was answered keeps what it read (the CHIPS run, 2026-12-17). Within a year the number
    // searches finish before its title search starts: for H.R. 4346 the title search's 41 pages added 6 filings (93 for
    // S. 1367), so a busy lda.gov spends what it answers on the numbers (Job C).
    let busy = false;
    // A ceiling of results for the whole read, newest first (fix 4d): each group of searches shares what is left; past it, each
    // search reads its newest page only, which also gives its count. H.R. 3684 has about 20,600 results; reading them took the
    // whole 270 s a records map waits.
    let pagesLeft = RESULTS_CEILING / LDA_PAGE;
    const send = (qs: readonly LdaFilingQuery[]) => {
      const each = Math.max(1, Math.min(BILL_MAX_PAGES, Math.floor(pagesLeft / Math.max(1, qs.length))));
      return inBatches(qs, LDA_CONCURRENCY, async (x) => {
        if (busy) return null;
        const a = await d.sources.searchFilings(x, { maxPages: each });
        if (a.status === "could_not_check") busy = true;
        pagesLeft -= a.status === "ok" ? Math.min(each, Math.max(1, Math.ceil((a.truncated?.read ?? a.rows.length) / LDA_PAGE))) : 1;
        return a;
      });
    };
    const byNumber: (SourceResult<LdaFiling> | null)[] = [];
    const byTitle: (SourceResult<LdaFiling> | null)[] = [];
    // After each group of searches, what is read so far is saved with the read's marker: a caller whose time is up serves it
    // (decision 040). Amendments are not looked up for it; one that names the bill already replaces its report.
    const sofar = async () => {
      const rows = applyAmendments([...keptOf([...byNumber, ...byTitle]).values()]).filter((f) => bills.some((b) => billMatch(f, b).tier !== "no")).sort(postedDesc);
      // Counted as the finished list counts: the bill's own filings, checked against its record (no near match, none from before it).
      d.onRead?.(rows.filter((f) => bills.some((b, i) => billMatch(f, b, facts[i] ?? undefined).tier === "match")));
      await progress(rows);
    };
    for (const year of years) {
      byNumber.push(...(await send(asQueries(numbers, year))));
      await sofar();
      byTitle.push(...(await send(asQueries(titles, year))));
      await sofar();
    }
    const answers = [...byNumber, ...byTitle];
    const answered = answers.filter((a): a is Answered => a !== null && a.status !== "could_not_check");
    if (answered.length === 0) return answers.find((a) => a?.status === "could_not_check") ?? { status: "could_not_check", source: "lda", reason: "server_error" };
    const joined = keptOf(answered);
    const { found: replacements, unchecked } = await amendmentsOf([...joined.values()], d);
    for (const f of replacements) joined.set(f.filing_uuid, f);
    // An amendment replaces its report even when it no longer names the bill; then neither is the bill's (review I8).
    const rows = applyAmendments([...joined.values()]).filter((f) => bills.some((b) => billMatch(f, b).tier !== "no")).sort(postedDesc);
    const fetchedAt = answered.map((a) => a.fetchedAt).sort().at(-1) ?? nowIso(d);
    const truncated = partOf(answered, answers.length - answered.length, unchecked, rows.length);
    if (rows.length === 0 && !truncated) return { status: "none", fetchedAt };
    const parts = truncated ? { numbers: partRead(byNumber), ...(titles.length > 0 ? { title: partRead(byTitle) } : {}) } : {};
    return { status: "ok", rows, fetchedAt, ...(truncated ? { truncated: { ...truncated, ...parts } } : {}) };
  };
  // "bills-newest": lists cached under "bills-all" were read oldest first, so a list cut at the page cap held the oldest filings.
  const key = { source: "lda" as const, query: `bills-newest/${congress}/${bills.map((b) => `${b.type}${b.number}`).join("+")}${named.length ? `/${named.join("+")}` : ""}` };
  const r = await cached(d.db, key, fetcher, filingRecord(d), d.maxAgeHours ?? MAX_AGE_HOURS, d.busyKeepMs, undefined, d.budgetMs);
  if (r.status !== "ok") return { searched, result: r, near: [] };
  const verdicts = r.rows.map((f) => {
    const ms = bills.map((b, i) => billMatch(f, b, facts[i] ?? undefined));
    return { f, match: ms.some((m) => m.tier === "match"), near: ms.find((m): m is Extract<BillMatch, { tier: "near" }> => m.tier === "near") };
  });
  const rows = verdicts.filter((v) => v.match).map((v) => v.f);
  const near = verdicts.flatMap((v) => (!v.match && v.near ? [{ filing: v.f, why: v.near.why }] : []));
  if (rows.length === 0 && !r.truncated) return { searched, result: { status: "none", fetchedAt: r.fetchedAt }, near };
  const posted = postedSpan(rows);
  return { searched, result: { ...r, rows, ...(r.truncated ? { truncated: { ...r.truncated, fetched: rows.length, ...(posted ? { posted } : {}) } } : {}) }, near };
}

/** lda.gov's ordering for a bill search: the newest-posted filings first. */
const NEWEST_FIRST = "-dt_posted";
type Answered = Exclude<SourceResult<LdaFiling>, { status: "could_not_check" }>;

/** How much of one group of searches was read: every one in full, none answered, or something between. */
function partRead(answers: readonly (SourceResult<LdaFiling> | null)[]): PartRead {
  const whole = answers.filter((a) => a !== null && a.status !== "could_not_check" && !(a.status === "ok" && a.truncated)).length;
  const none = answers.filter((a) => a === null || a.status === "could_not_check").length;
  return whole === answers.length ? "whole" : none === answers.length ? "none" : "part";
}

/** The first and last day the filings were posted, as filed (lda.gov writes Eastern time, so the day is the date it wrote). */
function postedSpan(rows: readonly LdaFiling[]): { from: string; to: string } | null {
  const days = rows.flatMap((f) => (typeof f.dt_posted === "string" && /^\d{4}-\d{2}-\d{2}/.test(f.dt_posted) ? [f.dt_posted.slice(0, 10)] : [])).sort();
  const [from, to] = [days[0], days.at(-1)];
  return from && to ? { from, to } : null;
}

/**
 * The amendments of each report group the bill search found with no amendment in it (review I8): an amendment that took the bill
 * off a report does not name the bill, so no bill search returns it. Looked up once per registrant, client and year, which
 * returns every period's filings at once (the CHIPS search had 490 such groups in 325 pairs a year; S. 1367, 257 in 105).
 * A lookup that gets no answer, or comes back cut, leaves its groups `unchecked`: their reports are kept as found, and the list
 * is marked partial. Once one lookup fails, the rest are not sent.
 */
async function amendmentsOf(found: readonly LdaFiling[], d: ToolDeps): Promise<{ found: LdaFiling[]; unchecked: number }> {
  const groupKey = (f: LdaFiling) => JSON.stringify(groupQuery(f));
  const amended = new Set(found.filter((f) => reportKind(f.filing_type)?.amendment).map(groupKey));
  const open = [...new Set(found.map(groupKey))].filter((k) => k !== "null" && !amended.has(k)).map((k) => JSON.parse(k) as Required<Pick<LdaFilingQuery, "registrant_id" | "client_id" | "filing_year" | "filing_period">>);
  const pairs = new Map<string, number>(); // "registrant|client|year" -> report groups in it
  for (const g of open) {
    const k = `${g.registrant_id}|${g.client_id}|${g.filing_year}`;
    pairs.set(k, (pairs.get(k) ?? 0) + 1);
  }
  let busy = false;
  const answers = await inBatches([...pairs.keys()], LDA_CONCURRENCY, async (k) => {
    if (busy) return null;
    const [registrant_id, client_id, filing_year] = k.split("|").map(Number);
    const a = await d.sources.searchFilings({ registrant_id, client_id, filing_year }, { maxPages: 2 });
    if (a.status === "could_not_check") busy = true;
    return a;
  });
  const groups = [...pairs.values()];
  const unchecked = answers.reduce((n, a, i) => n + (a === null || a.status === "could_not_check" || (a.status === "ok" && a.truncated) ? (groups[i] ?? 0) : 0), 0);
  return { found: answers.flatMap((a) => (a?.status === "ok" ? a.rows.filter((f) => reportKind(f.filing_type)?.amendment) : [])), unchecked };
}

/** Why the joined list is partial, if it is: searches read in part or cut at the page cap, searches with no answer, and report
 * groups whose amendments could not be looked up. A busy source anywhere makes the reason "source_busy". Null when whole. */
/** A bill's read stops at this many results, newest first, across all its searches (fix 4d): 100 pages of lda.gov's 25. */
export const RESULTS_CEILING = 2_500;
const LDA_PAGE = 25;

function partOf(answered: readonly SourceResult<LdaFiling>[], unanswered: number, unchecked: number, fetched: number): Truncated | null {
  const cut = answered.flatMap((a) => (a.status === "ok" && a.truncated ? [a.truncated] : []));
  if (cut.length === 0 && unanswered === 0 && unchecked === 0) return null;
  const busy = unanswered > 0 || unchecked > 0 || cut.some((t) => t.reason === "source_busy");
  const sum = (f: (t: Truncated) => number | undefined) => (cut.every((t) => f(t) !== undefined) ? cut.reduce((n, t) => n + (f(t) ?? 0), 0) : undefined);
  const [read, of] = [sum((t) => t.read), sum((t) => t.of)];
  return {
    fetched,
    // A bill's searches are read newest first to a ceiling (fix 4d): a search cut there holds its newest results, said as such.
    reason: busy ? "source_busy" : "ceiling",
    ...(cut.length > 0 && read !== undefined && of !== undefined ? { read, of, searches: cut.length } : {}),
    ...(unanswered > 0 ? { unanswered } : {}),
    ...(unchecked > 0 ? { unchecked } : {}),
  };
}

/**
 * A search for bill numbers (the owner's S. 1367 bug, 2026-12-17). Numbers start over every Congress, so the Congress is the
 * filing year's, or the current one when no year was given: never every year, which lda.gov answers oldest first. Nothing
 * found is "none": an older Congress is never searched in its place. The filings are billFilings', shared with the bill card.
 */
async function searchBills(asked: readonly Pick<BillRef, "type" | "number">[], q: LdaFilingQuery, d: ToolDeps) {
  const congress = congressOf(q.filing_year ?? Number(nowIso(d).slice(0, 4)));
  const bills: BillRef[] = asked.map((b) => ({ ...b, congress }));
  const years = yearsOf(congress);
  const facts = await Promise.all(bills.map((b) => factsOf(b, d)));
  const onRead = d.onRead && ((rows: readonly LdaFiling[]) => d.onRead?.(rows.filter((f) => passes(f, { ...q, filing_year: undefined }))));
  const found = await billFilings(bills, { ...d, onRead }, facts); // the running count keeps the question's filters, as `kept` does
  // The Congress-wide list is fetched and cached once; the question's other filters apply to it here (review I1). Its year only
  // picks the Congress: the agent is told "filing_year 2021" for the 117th, and cutting to that year left only 2021's
  // Legislative Branch filings of H.R. 4346, none from the CHIPS year (the CHIPS run, 2026-12-18).
  const kept = found.result.status === "ok" ? found.result.rows.filter((f) => passes(f, { ...q, filing_year: undefined })) : [];
  const result: SourceResult<LdaFiling> =
    found.result.status !== "ok" ? found.result : kept.length === 0 && !found.result.truncated ? { status: "none", fetchedAt: found.result.fetchedAt } : { ...found.result, rows: kept };
  const r = shaped(result, "lda", filingRecord(d), filingView);
  const total = r.status === "ok" ? r.records.length : 0;
  const partial = r.status === "ok" && r.truncated === true;
  const busy = found.result.status === "ok" && found.result.truncated?.reason === "source_busy";
  // Who is drawn is ranked in code (rulings 1 to 3 of 2026-12-18, lib/bill/rank.ts), the same way the records map ranks the card's
  // rows: forms naming the bill and a title in one activity first, then forms naming it; same-name records rank as one family.
  const named = new Set(kept.filter((f) => bills.some((b, i) => namesNumberAndTitle(f, b, billTitles(facts[i])))).map((f) => refFor("lda", f.filing_uuid)));
  const ranked = rankForMap(factRows(kept.map(filingRecord(d))), named);
  const labels = bills.map(billLabel).join(" or ");
  const others = ranked.clients - ranked.records.length;
  const title = facts[0]?.title ?? null;
  const bill = {
    bills: bills.map(billLabel),
    congress,
    years,
    ids: bills.map(billNodeId),
    note: `Bill numbers start over every Congress: these are the filings of the ${ordinal(congress)} Congress (${years.join(" and ")}) that name ${labels}. Draw only ${bills.map(billNodeId).join(" and ")} as bill boxes.${ranked.records.length > 0 ? ` \`ranked\` lists the ${ranked.records.length} client records to draw, ranked in code family by family (a family is the records whose names match once case, punctuation and endings such as Inc are set aside), each family by its combined forms that name ${labels} and one of its titles in the same activity, then by all forms naming ${labels} (a count of forms, not money, importance or side)${others > 0 ? `; ${others} other client records name it too and are not listed` : ""}. Records with the same \`family\` have names that match once case, punctuation and endings such as Inc or Corp are set aside: they are separate records and may not be one organization, so draw each as its own box with its own forms, never as one box, and draw no line between them (the app marks them). At most ${FAMILY_MAX} records of a family are listed; the app says how many more it has. Draw only these clients, from the records given, each one's line from its own forms; the records are their forms${busy ? `, of the ${total} forms read so far` : `, of ${total} forms`}. Say the ranking is by number of forms, family by family; give no count in your text.` : ""}${busy ? " This list is partial: lda.gov was busy and some of its results were not read, so give no count or total for the bill and say the list is partial." : partial ? " This list is partial: the bill has more results on lda.gov than the app reads, and the newest were read (the list is its newest part), so give no count or total for the bill and say the list is partial." : ""}${found.near.length > 0 ? ` ${found.near.length} more filings name the number but tie it to another Act, a law or another Congress; they are not this bill's filings and are not listed.` : ""}`,
  };
  if (r.status === "could_not_check") return r;
  if (r.status === "none") return { ...r, bill };
  const posted = busy ? postedSpan(kept) : null;
  // The ranked clients' forms: each one's newest first, in rank order, then the rest of theirs, newest first (the hunts read them).
  const byRef = new Map(r.records.map((x) => [x.ref, x]));
  const firsts = ranked.records.map((c) => c.ref);
  const inRank = new Set(ranked.records.map((c) => c.client.id));
  const rest = r.records.filter((x) => x.client !== null && inRank.has(x.client.id) && !firsts.includes(x.ref));
  const records = [...firsts.flatMap((ref) => byRef.get(ref) ?? []), ...rest].slice(0, MAX_BILL_FILINGS);
  const top = ranked.records.map((c, i) => {
    const m = ranked.drawn[i];
    return { client: c.client, forms: c.forms, named: c.named, newest: c.newest, ref: c.ref, family: c.family, filer: c.selfFiled ? "in-house" : (c.firm?.name ?? null), firm: m?.firm ?? null, rank: m?.rank, familyForms: m?.familyForms, familyRecords: m?.familyRecords, notDrawn: m?.notDrawn };
  });
  return { ...r, records, bill, total, ranked: { clients: ranked.clients, bill: { label: labels, title }, top }, ...(partial || busy ? { truncated: true } : {}), ...(busy ? { busy: true } : {}), ...(posted ? { posted } : {}) };
}


const has = (v: string | null | undefined, want: string): boolean => (v ?? "").toLowerCase().includes(want.trim().toLowerCase());
const lobbyistsOf = (f: LdaFiling) =>
  (f.lobbying_activities ?? []).flatMap((a) => (a as { lobbyists?: { lobbyist?: Lobbyist & { middle_name?: string | null }; covered_position?: string | null }[] }).lobbyists ?? []);

/** Whether a filing passes the search's filters besides the bill numbers, read from the filing itself as lda.gov reads them:
 * names and positions contain the words, case aside; ids, year, period and type are exact. */
function passes(f: LdaFiling, q: LdaFilingQuery): boolean {
  const c = f.client as { name?: string; state?: string | null } | undefined;
  return (
    (q.client_name === undefined || has(c?.name, q.client_name)) &&
    (q.registrant_name === undefined || has(f.registrant?.name, q.registrant_name)) &&
    (q.lobbyist_name === undefined || lobbyistsOf(f).some((l) => has(`${l.lobbyist?.first_name ?? ""} ${l.lobbyist?.last_name ?? ""}`, q.lobbyist_name as string) || has(l.lobbyist?.last_name, q.lobbyist_name as string))) &&
    (q.lobbyist_covered_position === undefined || lobbyistsOf(f).some((l) => has(l.covered_position, q.lobbyist_covered_position as string))) &&
    (q.filing_year === undefined || f.filing_year === Number(q.filing_year)) &&
    (q.filing_period === undefined || f.filing_period === q.filing_period) &&
    (q.filing_type === undefined || f.filing_type === q.filing_type) &&
    (q.client_state === undefined || (c?.state ?? "").toUpperCase() === q.client_state.toUpperCase()) &&
    (q.client_id === undefined || f.client?.id === Number(q.client_id)) &&
    (q.registrant_id === undefined || f.registrant?.id === Number(q.registrant_id))
  );
}

export async function getFilingTool(uuid: string, d: ToolDeps) {
  return through(d, "lda", { source: "lda", query: `filing/${uuid}` }, () => d.sources.getFiling(uuid), filingRecord(d), filingView);
}

// ---- bills ----
/** The cache key a bill is read under: the agent's get_bill and the bill card share it, so one read serves both. */
export const billCacheKey = (b: CongressBillRef) => ({ source: "congress" as const, query: `bill/${b.congress}/${b.type.toLowerCase()}/${b.number}` });
export const billRecord = (d: ToolDeps) => (bill: CongressBill): SourceRecord => {
  const id = `${bill.congress}-${bill.type.toLowerCase()}-${bill.number}`;
  if (!bill.legislationUrl) throw new Error(`bill ${id} carries no legislationUrl`);
  return { ref: refFor("congress", id), source: "congress", nativeId: id, url: bill.legislationUrl, fetchedAt: nowIso(d), payload: bill };
};

export async function getBillTool(b: CongressBillRef, d: ToolDeps) {
  const toRecord = billRecord(d);
  const view = (bill: CongressBill, ref: RecordRef) => ({
    ref, congress: bill.congress, type: bill.type, number: bill.number, title: bill.title, introduced: bill.introducedDate,
    sponsors: bill.sponsors.map((s) => ({ bioguideId: s.bioguideId, name: s.fullName })), latestAction: bill.latestAction,
    note: "Evidence for the panel only: a bill record is not a lobbying filing and never backs a map link.",
  });
  return through(d, "congress", billCacheKey(b), () => d.sources.getBill(b), toRecord, view);
}

// ---- committee money ----
export async function getCommitteeMoney(q: { committeeId: string; twoYearPeriod: number }, d: ToolDeps) {
  const toRecord = (x: FecReceipt): SourceRecord => {
    if (!x.pdf_url) throw new Error(`receipt ${x.sub_id} has no filing image`);
    return { ref: refFor("fec", x.sub_id), source: "fec", nativeId: x.sub_id, url: x.pdf_url, fetchedAt: nowIso(d), payload: x };
  };
  const fetcher = async (): Promise<SourceResult<FecReceipt>> => {
    const r = await d.sources.getReceipts({ committeeIds: [q.committeeId], twoYearPeriod: q.twoYearPeriod });
    if (r.status !== "ok") return r;
    const rows = r.rows.filter((x) => x.pdf_url); // a row with no filing image cannot be cited
    return rows.length === 0 ? { status: "none", fetchedAt: r.fetchedAt } : { ...r, rows };
  };
  const view = (x: FecReceipt, ref: RecordRef) => ({
    ref, committeeId: x.committee_id, committeeName: x.committee_name, contributor: x.contributor_name, amountUsd: x.amount, date: x.date, filedBy: x.filedBy,
    note: "Evidence for the panel only; label who filed it.",
  });
  return through(d, "fec", { source: "fec", query: `receipts/${q.committeeId}/${q.twoYearPeriod}` }, fetcher, toRecord, view);
}

// ---- members (the bundled congress-legislators snapshot; no per-record ref: it is a roster, not a filing) ----
export type MemberLookup = { byBioguide: (id: string) => Legislator | null; memberMoneyStatus: typeof memberMoneyStatus; load: () => Promise<unknown> };
export async function getMemberTool(bioguide: string, l: MemberLookup) {
  await l.load();
  const m = l.byBioguide(bioguide);
  if (!m) return { status: "none" as const, source: "legislators" as const };
  return {
    status: "ok" as const,
    source: "legislators" as const,
    member: { bioguide: m.bioguide, name: m.name, party: m.party, state: m.state, chamber: m.chamber, fecCandidateIds: m.fec },
    campaignRecords: l.memberMoneyStatus(m), // appointed_no_campaign_records means "appointed; no campaign records", never $0
  };
}
