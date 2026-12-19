// GovInfo's search service (api.govinfo.gov/search), for one job: the bills of one Congress whose title, or failing that whose
// text, holds every word of a typed topic (Task 32c). Congress.gov's API v3 has no keyword search (its bill list ignores a
// query; decision 031). GovInfo returns one package per bill version (BILLS-119hr10227ih); this keeps one entry per bill.
// Nothing here describes or ranks a bill beyond the search's own order: the person picks. Same api.data.gov key as Congress.gov.
import { getJson, type GetJsonOpts } from "./http";
import { BILL_TYPES, type BillRef } from "./lda";
import type { CouldNotCheck, SourceResult } from "./result";

const SEARCH = "https://api.govinfo.gov/search";
export const MAX_BILLS = 8;
const PAGE = 50; // versions of one bill share a page, so a page holds fewer bills than packages
const NO_KEY: CouldNotCheck = { status: "could_not_check", source: "govinfo", reason: "bad_request" };

export type BillHit = BillRef & { readonly matched: "title" | "text" };

/** Words that say nothing about a topic, and the question words people type around one. */
const STOP = new Set(["a", "an", "and", "are", "about", "act", "bill", "bills", "by", "for", "from", "how", "in", "is", "it", "lobbied", "lobbying", "of", "on", "or", "not", "the", "to", "what", "who", "with"]);

/** The topic's own words, lower case, letters and digits only (no search operator survives), at most six. */
export const topicWords = (topic: string): string[] =>
  [...new Set(topic.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").split(" ").filter((w) => w.length > 1 && !STOP.has(w)))].slice(0, 6);

const PACKAGE = /^BILLS-(\d{2,3})([a-z]+)(\d+)([a-z]+)$/;
const billOf = (packageId: string, congress: number): BillRef | null => {
  const m = PACKAGE.exec(packageId);
  if (!m || Number(m[1]) !== congress || !(BILL_TYPES as readonly string[]).includes(m[2] as string)) return null;
  return { congress, type: m[2] as BillRef["type"], number: Number(m[3]) };
};

async function search(query: string, key: string, opts: GetJsonOpts): Promise<SourceResult<{ packageId: string }>> {
  const url = new URL(SEARCH);
  url.searchParams.set("api_key", key);
  const body = JSON.stringify({ query, pageSize: PAGE, offsetMark: "*", sorts: [{ field: "score", sortOrder: "DESC" }] });
  const r = await getJson("govinfo", url, { method: "POST", headers: { "content-type": "application/json" }, body }, { ...opts, list: true });
  if (r.status !== "ok") return r;
  return { status: "ok", rows: (r.rows[0] as { results: { packageId: string }[] }).results, fetchedAt: r.fetchedAt };
}

/** Bills of `congress` whose title holds every word, then those whose text does; "none" when neither search finds one. */
export async function searchBills(words: readonly string[], congress: number, opts: GetJsonOpts = {}): Promise<SourceResult<BillHit>> {
  const key = process.env.CONGRESS_API_KEY;
  if (!key) return NO_KEY;
  const terms = words.join(" AND ");
  const base = `collection:BILLS AND congress:${congress}`;
  const hits = new Map<string, BillHit>();
  let fetchedAt = new Date().toISOString();
  for (const [matched, query] of [["title", `${base} AND title:(${terms})`], ["text", `${base} AND (${terms})`]] as const) {
    if (hits.size >= MAX_BILLS) break;
    const r = await search(query, key, opts);
    if (r.status === "could_not_check") return r;
    if (r.status === "none") continue;
    fetchedAt = r.fetchedAt;
    for (const p of r.rows) {
      const b = billOf(p.packageId, congress);
      const id = b ? `${b.type}${b.number}` : null;
      if (b && id && !hits.has(id) && hits.size < MAX_BILLS) hits.set(id, { ...b, matched });
    }
  }
  return hits.size === 0 ? { status: "none", fetchedAt } : { status: "ok", rows: [...hits.values()], fetchedAt };
}
