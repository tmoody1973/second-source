// Named-act search: real bills of every loaded Congress (117th to 119th, scripts/bills/load-bulk.mjs) whose titles hold a typed
// phrase, or whose titles are close to it in meaning. Every title a bill has carried counts (popular, short titles of any version
// or portion, official), because a name like "CHIPS and Science Act" is a popular title, not the display title.
// Word order: an exact title match first, then a bill with one title holding every word as typed, then one whose titles hold every
// word as typed between them, then one that holds a word only in another form (Postgres reads "chips" and "CHIP" as one word:
// Job C), then those holding some, rare words counting for more than common ones; then near spellings (pg_trgm). Ties go to enacted laws, then to bills more of whose titles hold
// the words (a bill named for the topic carries it in every version's title), then the closer text match, then the later Congress.
// Meaning (decision 052): when the caller passes an embedder, the phrase becomes one vector (lib/bills/embed.ts) and the bills
// whose stored title vectors are nearest (bill_embeddings, scripts/bills/embed-bills.mjs) and close enough (MEANING_FLOOR) are
// merged with the word list by reciprocal rank fusion. An exact title match stays first. The model never sees a bill or picks
// one: it turns the phrase into numbers, and only loaded bills come back. If the embedding call fails, the word list stands
// alone and the result says the meaning search did not answer (`meaning: "unavailable"`), never that nothing was found by it.
// Bills are never merged by name (rule 3): each candidate is one (congress, type, number), and a bill Congress.gov lists as
// related to another candidate says so, side by side. Nothing found is "none", with the words no title holds (rule 5).
import { and, desc, eq, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { billEmbeddings, bills, billTitles, EMBEDDING_DIMENSIONS } from "@/lib/db/schema";
import type { Embedder } from "./embed";
import { billUrl } from "@/lib/bill/card";
import { billLabel, type BillRef } from "@/lib/sources/lda";

export const MAX_CANDIDATES = 10;
/** How deep each ranked list (words, meaning) goes before they are merged. */
const DEPTH = 30;
/** Reciprocal rank fusion's constant (Cormack, Clarke and Buettcher, SIGIR 2009): a bill scores 1 / (RRF_K + its rank) per list. */
const RRF_K = 60;
/**
 * The least cosine similarity (1 is the same direction, 0 unrelated) a bill's title vector must have with the phrase to be
 * offered by meaning. Below it the nearest bills are only the least far, not close: "free parking for unicorns" must still be
 * "no records found". Set from the measured spread on the 20-query set and nonsense phrases (decision 052).
 */
export const MEANING_FLOOR = 0.5;
export { LOADED_FROM } from "./detect";

/** exact: a title is the name. all_words: one title holds every word as typed. spread: every word as typed, across titles.
 * word_forms: a word is held only in another form (`forms` says which). some_words: some of them. near: a close spelling.
 * meaning: no title holds the words, but its titles are close in meaning to the phrase (decision 052). */
export type BillMatch = "exact" | "all_words" | "spread" | "word_forms" | "some_words" | "near" | "meaning";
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
  /** Words its titles hold only in another form, and the form a title holds: [{ typed: "chips", found: "CHIP" }]. */
  forms?: { typed: string; found: string }[];
  /** "Public Law 117-167" when the bill became law. */
  law: string | null;
  latest: { date: string | null; text: string } | null;
  sponsor: string | null;
  url: string;
  /** Other candidates in this list that Congress.gov lists as related to this one (either way round). Never merged. */
  related: string[];
};
/** Present only when an embedder was passed. checked: the meaning search ran. unavailable: it did not answer, so the list is
 * the word search alone and says so. */
export type MeaningState = "checked" | "unavailable";
export type BillSearch =
  | { status: "ok"; phrase: string; words: string[]; bills: BillCandidate[]; meaning?: MeaningState }
  /** `missing`: words no title of any loaded bill holds, so a text search may still find them. */
  | { status: "none"; phrase: string; words: string[]; missing: string[]; meaning?: MeaningState };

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

type Hit = { congress: number; type: string; number: number; matchedTitle: string; match: BillMatch; forms?: { typed: string; found: string }[] };
/** A hit of one ranked list, with what the merge breaks ties on. `typedEach`: per word, whether a title holds it as typed. */
export type Ranked = Hit & { enacted: boolean; typedEach?: string };

/** A title holds the word as typed: a whole word, any case (the word is letters and digits only, so it is no pattern). */
const asTyped = (w: string): SQL => sql`${billTitles.title} ~* ${`\\m${w}\\M`}`;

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

async function wordHits(db: Db, phrase: string, counts: readonly { word: string; n: number }[]): Promise<Ranked[]> {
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
  // Which words a title holds as typed, each anywhere among its titles and all in one title.
  const typedEach = sql<string>`concat(${sql.join(counts.map((c) => sql`bool_or(${asTyped(c.word)})::int`), sql`, `)})`;
  const allInOne = sql.join(counts.map((c) => asTyped(c.word)), sql` and `);
  const typedOne = sql<boolean>`bool_or(${allInOne})`;
  const tier = sql<number>`case when ${exact} then 0 when ${typedOne} then 1 when ${held} = ${counts.length} and ${typedEach} = ${"1".repeat(counts.length)} then 2 when ${held} = ${counts.length} then 3 else 4 end`;
  const best = sql<string>`(array_agg(${billTitles.title} order by (${exactKeySql(billTitles.title)} = ${exactKey(phrase)}) desc, (${allInOne}) desc, ts_rank(${VEC}, ${any}) desc))[1]`;
  const enacted = sql<boolean>`(${bills.lawNumber} is not null)`;
  const rows = await db
    .select({ congress: billTitles.congress, type: billTitles.type, number: billTitles.number, held, tier, typedEach, best, enacted })
    .from(billTitles)
    .innerJoin(bills, billKey)
    .where(sql`${VEC} @@ (${any})`)
    .groupBy(billTitles.congress, billTitles.type, billTitles.number, bills.lawNumber)
    .orderBy(tier, desc(score), desc(enacted), desc(titlesHolding), desc(rank), desc(billTitles.congress), billTitles.type, billTitles.number)
    .limit(DEPTH);
  const TIERS: readonly BillMatch[] = ["exact", "all_words", "spread", "word_forms", "some_words"];
  return rows.map((r) => ({ congress: r.congress, type: r.type, number: r.number, matchedTitle: r.best, match: TIERS[Number(r.tier)] ?? "some_words", enacted: Boolean(r.enacted), typedEach: String(r.typedEach) }));
}

/** A word hit with the forms its titles hold for words none holds as typed (Job C); exact matches need none. */
async function withForms(db: Db, hit: Ranked, counts: readonly { word: string; n: number }[]): Promise<Hit> {
  const h: Hit = { congress: hit.congress, type: hit.type, number: hit.number, matchedTitle: hit.matchedTitle, match: hit.match };
  const typedEach = hit.typedEach;
  if (h.match === "exact" || h.match === "meaning" || h.match === "near" || typedEach === undefined) return h;
  const other = counts.filter((_c, i) => typedEach[i] !== "1").map((c) => c.word);
  const forms = (await Promise.all(other.map((w) => formFound(db, h, w)))).filter((f): f is { typed: string; found: string } => f !== null);
  return forms.length > 0 ? { ...h, forms } : h;
}

/** The bills whose title vectors are nearest the phrase's and at least MEANING_FLOOR alike, nearest first; only loaded bills. */
async function meaningHits(db: Db, vector: readonly number[]): Promise<Ranked[]> {
  const v = sql`${`[${vector.join(",")}]`}::halfvec(${sql.raw(String(EMBEDDING_DIMENSIONS))})`;
  // The inner query orders by distance alone, so the HNSW index serves it; the join to bills comes after.
  const near = db
    .select({ congress: billEmbeddings.congress, type: billEmbeddings.type, number: billEmbeddings.number, distance: sql<number>`(${billEmbeddings.embedding} <=> ${v})`.as("distance") })
    .from(billEmbeddings)
    .orderBy(sql`${billEmbeddings.embedding} <=> ${v}`)
    .limit(DEPTH)
    .as("near");
  const rows = await db
    .select({ congress: near.congress, type: near.type, number: near.number, distance: near.distance, title: bills.title, law: bills.lawNumber })
    .from(near)
    .innerJoin(bills, and(eq(bills.congress, near.congress), eq(bills.type, near.type), eq(bills.number, near.number)))
    .orderBy(near.distance);
  return rows
    .filter((r) => 1 - Number(r.distance) >= MEANING_FLOOR)
    .map((r) => ({ congress: r.congress, type: r.type, number: r.number, matchedTitle: r.title, match: "meaning" as const, enacted: r.law !== null }));
}

/** Word matches that stay ahead of anything meaning finds, in word order: a title with the typed name, or one title holding
 * every word as typed. Measured on the 20-query set: letting meaning reorder these lost "infrastructure law" (decision 052). */
const PINNED: ReadonlySet<BillMatch> = new Set(["exact", "all_words"]);

/**
 * Reciprocal rank fusion of the word list and the meaning list: each bill scores 1 / (RRF_K + rank) in each list it is on, so a
 * bill both lists rank well beats one only one list ranks first. Pinned word matches (PINNED) stay first, in word order. Ties go
 * to enacted laws, then the later Congress. A bill on both lists keeps its word match (what its titles hold).
 */
export function fuse(words: readonly Ranked[], meaning: readonly Ranked[]): Ranked[] {
  const exact = words.filter((w) => PINNED.has(w.match));
  const scores = new Map<string, { hit: Ranked; score: number }>();
  const add = (list: readonly Ranked[]) =>
    list.forEach((h, i) => {
      const k = keyOf(h);
      const prev = scores.get(k);
      scores.set(k, { hit: prev?.hit ?? h, score: (prev?.score ?? 0) + 1 / (RRF_K + i + 1) });
    });
  add(words);
  add(meaning);
  const exactKeys = new Set(exact.map(keyOf));
  const rest = [...scores.values()]
    .filter((s) => !exactKeys.has(keyOf(s.hit)))
    .sort((a, b) => b.score - a.score || Number(b.hit.enacted) - Number(a.hit.enacted) || b.hit.congress - a.hit.congress || a.hit.type.localeCompare(b.hit.type) || a.hit.number - b.hit.number)
    .map((s) => s.hit);
  return [...exact, ...rest];
}

/** The form of `word` a title of the bill holds when none holds it as typed ("CHIP" for "chips"), as Postgres marks it. */
async function formFound(db: Db, b: { congress: number; type: string; number: number }, word: string): Promise<{ typed: string; found: string } | null> {
  const q = tsq(word);
  const [r] = await db
    .select({ h: sql<string>`ts_headline('english', ${billTitles.title}, ${q}, 'StartSel=<<, StopSel=>>, HighlightAll=true')` })
    .from(billTitles)
    .where(and(eq(billTitles.congress, b.congress), eq(billTitles.type, b.type), eq(billTitles.number, b.number), sql`${VEC} @@ ${q}`))
    .limit(1);
  const found = r ? /<<([^<>]+)>>/.exec(r.h)?.[1] : undefined;
  return found ? { typed: word, found } : null;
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
      ...(h.forms ? { forms: h.forms } : {}),
      law: b.lawNumber ? `${b.lawType ?? "Public Law"} ${b.lawNumber}` : null,
      latest: b.latestActionText ? { date: b.latestActionDate, text: b.latestActionText } : null,
      sponsor: b.sponsor,
      url: billUrl(ref),
      related: hits.map(keyOf).filter((k) => related.has(k)),
    }];
  });
}

/** Ranked real bills for a phrase across every loaded Congress; "none" when no title holds it and none is close in meaning. */
export async function searchBillTitles(db: Db, phrase: string, opts: { embed?: Embedder } = {}): Promise<BillSearch> {
  // The embedding call runs while the word queries do; its failure is caught here and only marks the meaning search unavailable.
  const embedded = opts.embed ? opts.embed(phrase).then((e) => e.vector, () => null) : undefined;
  const words = searchWords(phrase);
  const counts = words.length > 0 ? await titleCounts(db, words) : [];
  const missing = counts.filter((c) => c.n === 0).map((c) => c.word);
  const byWords = counts.length > 0 && missing.length === 0 ? await wordHits(db, phrase, counts) : [];
  const vector = embedded ? await embedded : undefined;
  let meaning: MeaningState | undefined = embedded ? (vector ? "checked" : "unavailable") : undefined;
  let byMeaning: Ranked[] = [];
  if (vector) {
    try {
      byMeaning = await meaningHits(db, vector);
    } catch (e) {
      console.error(`bills/search: meaning query failed; words only (${e instanceof Error ? e.constructor.name : typeof e})`); // the class only (M7)
      meaning = "unavailable";
    }
  }
  const fused = await Promise.all(fuse(byWords, byMeaning).slice(0, MAX_CANDIDATES).map((h) => withForms(db, h, counts)));
  const near = await nearHits(db, phrase, new Set(fused.map(keyOf)), MAX_CANDIDATES - fused.length);
  const found = await candidates(db, [...fused, ...near]);
  const said = meaning ? { meaning } : {};
  if (found.length === 0) return { status: "none", phrase, words, missing, ...said };
  return { status: "ok", phrase, words, bills: found, ...said };
}
