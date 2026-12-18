// Named-act search: real bills of every loaded Congress (117th to 119th, scripts/bills/load-bulk.mjs) whose titles hold a typed
// phrase. Every title a bill has carried counts (popular, short titles of any version or portion, official), because a name
// like "CHIPS and Science Act" is a popular title, not the display title. Postgres only: no model, no embeddings.
// Order: an exact title match first, then bills whose titles hold every word, then those holding the phrase's rarest word,
// then near spellings (pg_trgm). Within each, enacted laws first, then the closer text match, then the later Congress.
// Bills are never merged by name (rule 3): each candidate is one (congress, type, number), and a bill Congress.gov lists as
// related to another candidate says so, side by side. Nothing found is "none", with the words no title holds (rule 5).
import { and, desc, eq, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { bills, billTitles } from "@/lib/db/schema";
import { billUrl } from "@/lib/bill/card";
import { billLabel, type BillRef } from "@/lib/sources/lda";

export const MAX_CANDIDATES = 10;

export type BillMatch = "exact" | "all_words" | "some_words" | "near";
export type BillCandidate = {
  /** "hr4346-117": the bill box id without "bill:". */
  id: string;
  congress: number;
  type: BillRef["type"];
  number: number;
  /** "H.R. 4346" */
  label: string;
  /** The display title. */
  title: string;
  /** The title the phrase matched, when it is not the display title ("CHIPS Act of 2022"). */
  matchedTitle: string | null;
  match: BillMatch;
  /** "Public Law 117-167" when the bill became law. */
  law: string | null;
  latest: { date: string | null; text: string } | null;
  sponsor: string | null;
  url: string;
  /** Other candidates in this list that Congress.gov lists as related to this one (either way round). Never merged. */
  related: string[];
};
export type BillSearch =
  | { status: "ok"; phrase: string; words: string[]; bills: BillCandidate[] }
  /** `missing`: words no title of any loaded bill holds, so a text search may still find them. */
  | { status: "none"; phrase: string; words: string[]; missing: string[] };

/** Words that say nothing about which bill: question words, and the words every Act name carries. */
const STOP = new Set(["a", "an", "and", "are", "about", "act", "acts", "bill", "bills", "by", "for", "from", "how", "in", "is", "it", "law", "laws", "lobbied", "lobbies", "lobby", "lobbying", "me", "of", "on", "or", "not", "show", "the", "to", "what", "who", "with"]);

/** The phrase's own words, lower case, letters and digits only (nothing typed reaches the query as an operator), at most six. */
export const searchWords = (phrase: string): string[] =>
  [...new Set(phrase.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").split(" ").filter((w) => w.length > 1 && !STOP.has(w)))].slice(0, 6);

/** A title or phrase reduced for the exact test: "The CHIPS Act of 2022" and "chips acts" are both "chips". Mirrored in SQL. */
export const exactKey = (s: string): string =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/^ *(the )?/, "").replace(/( acts?)?( of)?( (19|20)[0-9]{2})? *$/, "").trim();
const exactKeySql = (col: SQL | typeof billTitles.title): SQL =>
  sql`trim(regexp_replace(regexp_replace(regexp_replace(lower(${col}), '[^a-z0-9]+', ' ', 'g'), '^ *(the )?', ''), '( acts?)?( of)?( (19|20)[0-9]{2})? *$', ''))`;

const VEC = sql`to_tsvector('english', ${billTitles.title})`; // the bill_titles_fts_idx expression, exactly
const tsq = (w: string): SQL => sql`plainto_tsquery('english', ${w})`;
const billKey = and(eq(bills.congress, billTitles.congress), eq(bills.type, billTitles.type), eq(bills.number, billTitles.number));

type Hit = { congress: number; type: string; number: number; matchedTitle: string; match: BillMatch };

/** How many titles hold each word (capped: only "none", "few" and "many" matter). Words Postgres drops as stop words go. */
async function titleCounts(db: Db, words: readonly string[]): Promise<{ word: string; n: number }[]> {
  const out: { word: string; n: number }[] = [];
  for (const word of words) {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(sql`(select 1 from ${billTitles} where ${VEC} @@ ${tsq(word)} limit 5000) as hits`);
    const [empty] = await db.select({ e: sql<boolean>`numnode(${tsq(word)}) = 0` }).from(sql`(select 1) as one`);
    if (!empty?.e) out.push({ word, n: r?.n ?? 0 });
  }
  return out;
}

async function wordHits(db: Db, phrase: string, counts: readonly { word: string; n: number }[]): Promise<Hit[]> {
  const qs = counts.map((c) => tsq(c.word));
  const any = sql.join(qs, sql` || `);
  const held = sql<number>`(${sql.join(qs.map((q) => sql`bool_or(${VEC} @@ ${q})::int`), sql` + `)})`;
  // A rare word says more about which bill than a common one: "insulin" outweighs "prices". Weight = ln(1 + 5000 / titles holding it).
  const weight = (n: number) => Math.log(1 + 5000 / Math.max(n, 1));
  const score = sql<number>`(${sql.join(qs.map((q, i) => sql`bool_or(${VEC} @@ ${q})::int * ${weight(counts[i]!.n)}::float8`), sql` + `)})`;
  const exact = sql<boolean>`bool_or(${exactKeySql(billTitles.title)} = ${exactKey(phrase)})`;
  const rank = sql<number>`max(ts_rank(${VEC}, ${any}))`;
  // How many of the bill's titles hold a word: a bill named for the topic carries it in every version's title.
  const titlesHolding = sql<number>`count(*)`;
  const best = sql<string>`(array_agg(${billTitles.title} order by (${exactKeySql(billTitles.title)} = ${exactKey(phrase)}) desc, ts_rank(${VEC}, ${any}) desc))[1]`;
  const enacted = sql<boolean>`(${bills.lawNumber} is not null)`;
  const rows = await db
    .select({ congress: billTitles.congress, type: billTitles.type, number: billTitles.number, held, exact, best })
    .from(billTitles)
    .innerJoin(bills, billKey)
    .where(sql`${VEC} @@ (${any})`)
    .groupBy(billTitles.congress, billTitles.type, billTitles.number, bills.lawNumber)
    .orderBy(desc(exact), desc(sql`(${held} = ${counts.length})`), desc(score), desc(enacted), desc(titlesHolding), desc(rank), desc(billTitles.congress), billTitles.type, billTitles.number)
    .limit(MAX_CANDIDATES);
  return rows.map((r) => ({ congress: r.congress, type: r.type, number: r.number, matchedTitle: r.best, match: r.exact ? "exact" : Number(r.held) === counts.length ? "all_words" : "some_words" }));
}

/** Near spellings: a title with a stretch close to the phrase (pg_trgm word similarity, its default 0.6 threshold). */
async function nearHits(db: Db, phrase: string, skip: ReadonlySet<string>, limit: number): Promise<Hit[]> {
  const p = phrase.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (p.length < 4 || limit <= 0) return [];
  const sim = sql<number>`max(word_similarity(${p}, ${billTitles.title}))`;
  const rows = await db
    .select({ congress: billTitles.congress, type: billTitles.type, number: billTitles.number, best: sql<string>`(array_agg(${billTitles.title} order by word_similarity(${p}, ${billTitles.title}) desc))[1]` })
    .from(billTitles)
    .innerJoin(bills, billKey)
    .where(sql`${p} <% ${billTitles.title}`)
    .groupBy(billTitles.congress, billTitles.type, billTitles.number, bills.lawNumber)
    .orderBy(desc(sim), desc(sql`(${bills.lawNumber} is not null)`), desc(billTitles.congress))
    .limit(limit + skip.size);
  return rows
    .filter((r) => !skip.has(`${r.type}${r.number}-${r.congress}`))
    .slice(0, limit)
    .map((r) => ({ congress: r.congress, type: r.type, number: r.number, matchedTitle: r.best, match: "near" as const }));
}

const keyOf = (b: { congress: number; type: string; number: number }) => `${b.type}${b.number}-${b.congress}`;

async function candidates(db: Db, hits: readonly Hit[]): Promise<BillCandidate[]> {
  if (hits.length === 0) return [];
  const rows = await db
    .select()
    .from(bills)
    .where(or(...hits.map((h) => and(eq(bills.congress, h.congress), eq(bills.type, h.type), eq(bills.number, h.number)))));
  const byKey = new Map(rows.map((r) => [keyOf(r), r]));
  const listed = new Set(hits.map(keyOf));
  return hits.flatMap((h): BillCandidate[] => {
    const b = byKey.get(keyOf(h));
    if (!b) return [];
    const type = b.type as BillRef["type"];
    const ref = { congress: b.congress, type, number: b.number };
    const id = keyOf(b);
    const related = new Set(b.related.map(keyOf).filter((k) => listed.has(k) && k !== id));
    for (const other of rows) if (other !== b && listed.has(keyOf(other)) && other.related.some((r) => keyOf(r) === id)) related.add(keyOf(other));
    return [{
      id, congress: b.congress, type, number: b.number, label: billLabel(ref), title: b.title,
      matchedTitle: h.matchedTitle.toLowerCase() === b.title.toLowerCase() ? null : h.matchedTitle,
      match: h.match,
      law: b.lawNumber ? `${b.lawType ?? "Public Law"} ${b.lawNumber}` : null,
      latest: b.latestActionText ? { date: b.latestActionDate, text: b.latestActionText } : null,
      sponsor: b.sponsor,
      url: billUrl(ref),
      related: hits.map(keyOf).filter((k) => related.has(k)),
    }];
  });
}

/** Ranked real bills for a phrase across every loaded Congress; "none" when no title holds it. */
export async function searchBillTitles(db: Db, phrase: string): Promise<BillSearch> {
  const words = searchWords(phrase);
  const counts = words.length > 0 ? await titleCounts(db, words) : [];
  const missing = counts.filter((c) => c.n === 0).map((c) => c.word);
  const byWords = counts.length > 0 && missing.length === 0 ? await wordHits(db, phrase, counts) : [];
  const near = await nearHits(db, phrase, new Set(byWords.map(keyOf)), MAX_CANDIDATES - byWords.length);
  const found = await candidates(db, [...byWords, ...near]);
  if (found.length === 0) return { status: "none", phrase, words, missing };
  return { status: "ok", phrase, words, bills: found };
}

/** For tests and the loader's report: whether any bill is loaded at all. */
export async function billsLoaded(db: Db): Promise<boolean> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(sql`(select 1 from ${bills} limit 1) as one`);
  return (r?.n ?? 0) > 0;
}

