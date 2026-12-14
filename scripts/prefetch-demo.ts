// Fills the record cache for the demo case: S. 4591, S. 1367, H.R. 2794 and H.R. 8915 (119th).
// Run:  npx tsx --env-file=.env.local scripts/prefetch-demo.ts          (writes to the Neon dev branch)
//       npx tsx --env-file=.env.local scripts/prefetch-demo.ts --dry    (reads sources, writes nothing)
import { getDb, type Db } from "@/lib/db/client";
import { cached, refFor, type SourceRecord } from "@/lib/records/cache";
import { getContributionsFrom, getReceipts, getCommittee, getForm1, type FecCommittee, type FecForm1, type FecReceipt } from "@/lib/sources/fec";
import { getBill, type CongressBill } from "@/lib/sources/congress";
import { applyAmendments, billMatches, searchFilings, type BillRef, type LdaFiling } from "@/lib/sources/lda";
import { getJson } from "@/lib/sources/http";
import type { SourceResult } from "@/lib/sources/result";
import { PAC_LINKS } from "./prefetch-pacs";

const DEV_ENDPOINT = "ep-noisy-bar-awak3h5y";
const MAX_AGE_H = 24;
const GROUP = 1; // OpenFEC allows 10 ids a call, but multi-committee Schedule A queries answered 504 here; one id a call works
const FEC_CALL_CEILING = 300; // this run, all FEC calls counted
const RECEIPT_PAGES = 3; // 100 rows a page: keeps the FEC calls modest, and a cut list is marked truncated
const DRY = process.argv.includes("--dry");

const BILLS: readonly BillRef[] = [
  { congress: 119, type: "s", number: 4591 },
  { congress: 119, type: "s", number: 1367 },
  { congress: 119, type: "hr", number: 2794 },
  { congress: 119, type: "hr", number: 8915 },
];
const SPELLINGS = (b: BillRef): string[] =>
  b.type === "s"
    ? [`"S. ${b.number}"`, `"S.${b.number}"`, `"S ${b.number}"`]
    : [`"H.R. ${b.number}"`, `"H.R.${b.number}"`, `"HR ${b.number}"`, `"H. R. ${b.number}"`];
const YEARS = [2025, 2026] as const;

const counts: Record<string, number> = {};
const bump = (k: string, n = 1) => (counts[k] = (counts[k] ?? 0) + n);
const failures: string[] = [];
let fecCalls = 0;
// Counts every request that leaves for OpenFEC (retries included); cache replays never reach it.
const fecFetch: typeof fetch = (input, init) => {
  fecCalls += 1;
  return fetch(input, init);
};

function guard(): void {
  const url = process.env.DATABASE_URL;
  const host = url ? new URL(url).host : "";
  if (!host.includes(DEV_ENDPOINT)) {
    console.log("refusing: not the dev branch");
    process.exit(1);
  }
  console.log("dev branch confirmed");
}

// ponytail: --dry skips the database; the cache is a pass-through then.
async function through<T>(db: Db | null, key: { source: SourceRecord["source"]; query: string }, fetcher: () => Promise<SourceResult<T>>, toRecord: (r: T) => SourceRecord): Promise<SourceResult<T>> {
  const r = db ? await cached(db, key, fetcher, toRecord, MAX_AGE_H) : await fetcher();
  if (r.status === "could_not_check") failures.push(`${key.source} ${key.query}: ${r.reason}${r.httpStatus ? ` ${r.httpStatus}` : ""}`);
  return r;
}

const now = () => new Date().toISOString();

async function fetchBills(db: Db | null): Promise<void> {
  for (const b of BILLS) {
    const toRecord = (bill: CongressBill): SourceRecord => {
      if (!bill.legislationUrl) throw new Error(`bill ${b.type}${b.number} carries no legislationUrl`);
      return { ref: refFor("congress", `${b.congress}-${b.type}-${b.number}`), source: "congress", nativeId: `${b.congress}-${b.type}-${b.number}`, url: bill.legislationUrl, fetchedAt: now(), payload: bill };
    };
    const r = await through(db, { source: "congress", query: `bill/${b.congress}/${b.type}/${b.number}` }, () => getBill({ congress: b.congress, type: b.type, number: b.number }), toRecord);
    if (r.status === "ok") bump("congress bills", r.rows.length);
    else if (r.status === "none") bump("congress bills none");
  }
}

type Filing = LdaFiling & { filing_document_url?: string | null };
const filingRecord = (f: Filing): SourceRecord => ({
  ref: refFor("lda", f.filing_uuid), source: "lda", nativeId: f.filing_uuid, url: f.filing_document_url as string, fetchedAt: now(), payload: f,
});

async function fetchFilings(db: Db | null): Promise<readonly Filing[]> {
  const queries = [
    ...BILLS.flatMap((b) => SPELLINGS(b)),
    '"NO FAKES"',
  ].flatMap((phrase) => YEARS.map((filing_year) => ({ filing_specific_lobbying_issues: phrase, filing_year })));
  const all = new Map<string, Filing>();
  for (const q of queries) {
    // Only filings whose text names one of the four numbers are kept (data rule 3); a title hit alone is dropped.
    const fetcher = async (): Promise<SourceResult<Filing>> => {
      const r = await searchFilings(q, { maxPages: 40 });
      if (r.status !== "ok") return r;
      const kept = r.rows.filter((f) => BILLS.some((b) => billMatches(f, b)));
      bump("lda title/number hits dropped (no bill number in text)", r.rows.length - kept.length);
      const withUrl = kept.filter((f) => typeof (f as Filing).filing_document_url === "string" && (f as Filing).filing_document_url);
      bump("lda filings skipped (no filing_document_url)", kept.length - withUrl.length);
      return withUrl.length === 0 ? { status: "none", fetchedAt: r.fetchedAt } : { status: "ok", rows: withUrl, fetchedAt: r.fetchedAt };
    };
    const r = await through(db, { source: "lda", query: JSON.stringify(q) }, fetcher, filingRecord);
    if (r.status === "ok") for (const f of r.rows) all.set(f.filing_uuid, f);
  }
  const merged = applyAmendments([...all.values()]) as readonly Filing[];
  bump("lda filings (matched, cleaned)", merged.length);
  return merged;
}

type Party = { url?: unknown; id?: unknown; [k: string]: unknown };
async function fetchParties(db: Db | null, kind: "registrants" | "clients", ids: readonly number[]): Promise<void> {
  const key = process.env.LDA_API_KEY;
  if (!key) throw new Error("LDA_API_KEY is not set");
  for (const id of ids) {
    const fetcher = async (): Promise<SourceResult<Party>> => {
      const r = await getJson("lda", new URL(`${kind}/${id}/`, "https://lda.gov/api/v1/"), { headers: { Accept: "application/json", Authorization: `Token ${key}` } });
      if (r.status !== "ok") return r;
      const p = r.rows[0] as Party;
      if (typeof p.url !== "string" || !p.url) {
        bump(`lda ${kind} skipped (payload has no url)`);
        return { status: "could_not_check", source: "lda", reason: "bad_request" };
      }
      return { status: "ok", rows: [p], fetchedAt: r.fetchedAt };
    };
    const native = `${kind === "registrants" ? "registrant" : "client"}:${id}`;
    const toRecord = (p: Party): SourceRecord => ({ ref: refFor("lda", native), source: "lda", nativeId: native, url: p.url as string, fetchedAt: now(), payload: p });
    const r = await through(db, { source: "lda", query: `${kind}/${id}` }, fetcher, toRecord);
    if (r.status === "ok") bump(`lda ${kind}`);
  }
}

type CommitteeRow = { committee: FecCommittee; form1: FecForm1 };
const receiptRecord = (x: FecReceipt): SourceRecord => ({ ref: refFor("fec", x.sub_id), source: "fec", nativeId: x.sub_id, url: x.pdf_url as string, fetchedAt: now(), payload: x });
/** Rows without their own pdf_url cannot be cited, so they are counted and left out. */
function withPdf(r: SourceResult<FecReceipt>, label: string): SourceResult<FecReceipt> {
  if (r.status !== "ok") return r;
  const rows = r.rows.filter((x) => x.pdf_url);
  bump(`${label} skipped (pdf_url null)`, r.rows.length - rows.length);
  return rows.length === 0 ? { status: "none", fetchedAt: r.fetchedAt } : { ...r, rows };
}

async function fetchFec(db: Db | null, found: ReadonlySet<number>): Promise<void> {
  const links = PAC_LINKS.filter((l) => l.ldaClientIds.some((id) => found.has(id)));
  console.log(`PAC links with a client on the matched filings: ${links.length}`);
  for (const l of links) console.log(`  ${l.committeeId} <- client ${l.ldaClientIds.join("/")} (${l.filedField})`);
  const ids = [...new Set(links.map((l) => l.committeeId))];
  const groups = Array.from({ length: Math.ceil(ids.length / GROUP) }, (_, i) => ids.slice(i * GROUP, i * GROUP + GROUP));
  const projected = ids.length * 2 + groups.length * RECEIPT_PAGES * 2; // committee + Form 1, receipts and gifts at the page cap
  console.log(`projected FEC calls <= ${projected}`);
  if (projected > FEC_CALL_CEILING) {
    console.log(`stopping: projected ${projected} FEC calls is over ${FEC_CALL_CEILING}`);
    process.exit(1);
  }
  // A committee becomes a record only with its latest Form 1 pdf_url as the record's own url.
  for (const id of ids) {
    const fetcher = async (): Promise<SourceResult<CommitteeRow>> => {
      const c = await getCommittee(id, { fetchImpl: fecFetch });
      if (c.status !== "ok") return c;
      const f = await getForm1(id, { fetchImpl: fecFetch });
      if (f.status === "none") {
        bump("fec committees skipped (no Form 1 with a pdf_url)");
        return f;
      }
      if (f.status !== "ok") return f;
      return { status: "ok", rows: [{ committee: c.rows[0], form1: f.rows[0] }], fetchedAt: f.fetchedAt };
    };
    const native = `committee:${id}`;
    const toRecord = (x: CommitteeRow): SourceRecord => ({ ref: refFor("fec", native), source: "fec", nativeId: native, url: x.form1.pdf_url, fetchedAt: now(), payload: x });
    const r = await through(db, { source: "fec", query: `committee+form1 ${id}` }, fetcher, toRecord);
    if (r.status === "ok") {
      bump("fec committees stored (with Form 1)");
      console.log(`  ${id} affiliated_committee_name=${JSON.stringify(r.rows[0].committee.affiliated_committee_name)}`);
    }
  }
  for (const id of ids) {
    const fetcher = async (): Promise<SourceResult<FecReceipt>> => withPdf(await getContributionsFrom({ committeeId: id, twoYearPeriod: 2026, maxPages: RECEIPT_PAGES }, { fetchImpl: fecFetch }), "fec contributions-from");
    const r = await through(db, { source: "fec", query: `contributions-from 2026 ${id}` }, fetcher, receiptRecord);
    if (r.status === "ok") {
      bump("fec contributions-from rows", r.rows.length);
      if (r.truncated) bump("fec contributions-from lists cut by the page cap");
    }
  }
  for (const g of groups) {
    const fetcher = async (): Promise<SourceResult<FecReceipt>> => withPdf(await getReceipts({ committeeIds: g, twoYearPeriod: 2026 }, { maxPages: RECEIPT_PAGES, fetchImpl: fecFetch }), "fec receipts");
    const r = await through(db, { source: "fec", query: `receipts 2026 ${g.join(",")}` }, fetcher, receiptRecord);
    if (r.status === "ok") bump("fec receipts", r.rows.length);
  }
}

async function main(): Promise<void> {
  let db: Db | null = null;
  if (!DRY) {
    guard();
    db = getDb();
  }
  await fetchBills(db);
  const filings = await fetchFilings(db);
  const regIds = [...new Set(filings.flatMap((f) => (f.registrant ? [f.registrant.id] : [])))];
  const cliIds = [...new Set(filings.flatMap((f) => (f.client ? [f.client.id] : [])))];
  await fetchParties(db, "registrants", regIds);
  await fetchParties(db, "clients", cliIds);
  await fetchFec(db, new Set(cliIds));
  console.log(JSON.stringify({ counts, fecCalls, failures }, null, 2));
  process.exit(failures.length ? 2 : 0);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : "prefetch failed");
  process.exit(1);
});
