// Task 32c: "Type any topic". POST /api/learn/topic finds real bills whose titles hold the topic, from every Congress the app
// has loaded (lib/bills/search.ts, the app's own database, free); when no title holds it, bills of the current Congress whose
// title or text holds the words (GovInfo search), each shown as Congress.gov records it: title, number, latest action, sponsor. No model
// reads the topic or picks a bill: the person picks one. POST /api/learn/bill then loads that bill the way a bill question
// does (its Congress.gov record, every lobbying form that names it, amendments applied; lib/bill/load.ts) and builds the five
// screens from those forms in code. Each call that reaches GovInfo or Congress.gov counts one reply against the guest's and the
// network's daily caps, at no cost; a topic the loaded titles answer counts nothing, unless the search by meaning runs (an
// embedder is passed: one AI Gateway embedding call, decision 052), which counts that one reply up front and nothing more.
import { z } from "zod";
import type { Embedder } from "@/lib/bills/embed";
import { LOADED_FROM, searchBillTitles, type BillSearch, type MeaningState } from "@/lib/bills/search";
import { json } from "@/lib/ask/handler";
import { billCard } from "@/lib/bill/card";
import type { BillStages } from "@/lib/bill/load";
import type { Db } from "@/lib/db/client";
import { guestId, chargedAs, type CookieReader } from "@/lib/limits/guest";
import { charge, easternDay } from "@/lib/limits/spend";
import { billNumberLabel } from "@/lib/plain/summary";
import type { BillBrief, CongressBillRef } from "@/lib/sources/congress";
import { inBatches, parseBillId } from "@/lib/sources/lda";
import type { BillHit } from "@/lib/sources/govinfo";
import { topicWords } from "@/lib/sources/govinfo";
import type { SourceName, SourceResult } from "@/lib/sources/result";
import { walkBillOf } from "./from-map";
import type { LearnStory } from "./types";
import { currentCongress, walkStory, type WalkInput } from "./walk";
import { dateWords } from "./words";

export type LearnDeps = {
  db: Db;
  cookies: CookieReader;
  /** YYYY-MM-DD; Eastern by default, the day the caps count. */
  today?: string;
};
export type TopicDeps = LearnDeps & {
  /** Every loaded bill title (lib/bills/search.ts); by default the app's own database. */
  searchTitles?: (topic: string) => Promise<BillSearch>;
  /** The phrase's meaning vector (lib/bills/embed.ts). Set: the title search also searches by meaning, and the topic counts one reply up front. */
  embed?: Embedder;
  searchBills: (words: readonly string[], congress: number) => Promise<SourceResult<BillHit>>;
  getBillBrief: (b: CongressBillRef) => Promise<SourceResult<BillBrief>>;
};
export type LearnBillDeps = LearnDeps & { stages: BillStages };

export type TopicBill = {
  /** "s1367-119": what POST /api/learn/bill takes. */
  id: string;
  label: string;
  title: string;
  /** "April 9, 2025: Read twice and referred to the Committee on the Judiciary." */
  latest: string | null;
  sponsor: string | null;
  url: string;
  /** Where the topic's words were found; "near": a title spelled close to the topic, not the same; "meaning": titles close to
   * the topic in meaning that do not hold its words. */
  matched: "title" | "text" | "near" | "meaning";
  congress: number;
  /** "Public Law 117-167" when the bill became law (known for loaded titles only). */
  law: string | null;
};
export type TopicAnswer =
  | { status: "ok"; words: string[]; /** null: bills from every loaded Congress, by title. */ congress: number | null; bills: TopicBill[]; /** Bills found that Congress.gov did not describe just now. */ unread: number; meaning?: MeaningState }
  /** `titlesFrom`: every loaded bill title from this Congress on was checked too. `meaning`: whether they were searched by meaning too. */
  | { status: "none"; words: string[]; congress: number; titlesFrom?: number; meaning?: MeaningState }
  | { status: "could_not_check"; source: SourceName };

const topicShape = z.object({ topic: z.string().trim().min(2).max(120) });
const billShape = z.object({ bill: z.string().regex(/^[a-z]+\d+-\d+$/) });
const NO_STORE = { "content-type": "application/json", "cache-control": "no-store" };

/** One reply against the guest's and the network's daily caps (a free source call, no money), or the 429 that says the cap is reached. */
export async function paid(req: Request, deps: LearnDeps): Promise<{ cookie: HeadersInit } | Response> {
  const g = guestId(deps.cookies);
  const cookie: HeadersInit = g.setCookie ? { "set-cookie": g.setCookie } : {};
  const r = await charge(deps.db, { kind: "guest", id: g.id, ...chargedAs(deps.cookies, req.headers, easternDay()) }, "tool");
  return r.ok ? { cookie } : json(429, r.message, cookie);
}

async function body(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return undefined;
  }
}

const URL_PATH: Readonly<Record<string, string>> = { s: "senate-bill", hr: "house-bill", sjres: "senate-joint-resolution", hjres: "house-joint-resolution", sres: "senate-resolution", hres: "house-resolution", sconres: "senate-concurrent-resolution", hconres: "house-concurrent-resolution" };
const ordinal = (n: number): string => `${n}${[11, 12, 13].includes(n % 100) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;

/** Bills whose loaded titles hold the topic (or are close to it in meaning), or a null answer to search GovInfo instead (none
 * found, or the database did not answer), with whether the meaning search ran. */
async function byTitle(topic: string, deps: TopicDeps): Promise<{ answer: TopicAnswer | null; meaning?: MeaningState }> {
  let r: BillSearch;
  try {
    r = await (deps.searchTitles ?? ((t: string) => searchBillTitles(deps.db, t, deps.embed ? { embed: deps.embed } : {})))(topic);
  } catch (e) {
    console.error(`learn/topic: title search failed; searching GovInfo instead (${e instanceof Error ? e.constructor.name : typeof e})`); // the class only (M7)
    return { answer: null };
  }
  const meaning = r.meaning ? { meaning: r.meaning } : {};
  if (r.status !== "ok") return { answer: null, ...meaning };
  const bills = r.bills.map((b): TopicBill => ({
    id: b.id,
    label: b.label,
    title: b.title,
    latest: b.latest ? `${b.latest.date ? `${dateWords(b.latest.date)}: ` : ""}${b.latest.text}` : null,
    sponsor: b.sponsor,
    url: b.url,
    matched: b.match === "near" || b.match === "meaning" ? b.match : "title",
    congress: b.congress,
    law: b.law,
  }));
  return { answer: { status: "ok", words: r.words, congress: null, bills, unread: 0, ...meaning }, ...meaning };
}

export async function handleTopic(req: Request, deps: TopicDeps): Promise<Response> {
  const parsed = topicShape.safeParse(await body(req));
  if (!parsed.success) return json(400, "Type a topic of two to 120 characters.");
  const words = topicWords(parsed.data.topic);
  if (words.length === 0) return json(400, "Type a topic with at least one word that says what it is about, such as insulin prices.");
  // The meaning search is a paid call, so it counts the topic's one reply before it runs; GovInfo after it counts nothing more.
  const early = deps.embed ? await paid(req, deps) : null;
  if (early instanceof Response) return early;
  const titled = await byTitle(parsed.data.topic, deps);
  if (titled.answer !== null) return new Response(JSON.stringify(titled.answer), { status: 200, headers: { ...NO_STORE, ...early?.cookie } });
  const ok = early ?? (await paid(req, deps));
  if (ok instanceof Response) return ok;
  const congress = currentCongress(deps.today ?? easternDay());
  const found = await deps.searchBills(words, congress);
  const send = (a: TopicAnswer) => new Response(JSON.stringify(a), { status: 200, headers: { ...NO_STORE, ...ok.cookie } });
  const none: TopicAnswer = { status: "none", words, congress, titlesFrom: LOADED_FROM, ...(titled.meaning ? { meaning: titled.meaning } : {}) };
  if (found.status === "could_not_check") return send({ status: "could_not_check", source: found.source });
  if (found.status === "none") return send(none);
  const briefs = await inBatches(found.rows, 4, (h) => deps.getBillBrief(h).then((r) => ({ h, r })));
  const bills = briefs.flatMap(({ h, r }): TopicBill[] => {
    const b = r.status === "ok" ? r.rows[0] : undefined;
    if (!b) return [];
    return [{
      id: `${h.type}${h.number}-${h.congress}`,
      label: billNumberLabel(h.type, String(h.number)),
      title: b.title,
      latest: b.latestAction ? `${dateWords(b.latestAction.actionDate)}: ${b.latestAction.text}` : null,
      sponsor: b.sponsor,
      url: b.legislationUrl ?? `https://www.congress.gov/bill/${ordinal(h.congress)}-congress/${URL_PATH[h.type]}/${h.number}`,
      matched: h.matched,
      congress: h.congress,
      law: null,
    }];
  });
  const unread = briefs.filter(({ r }) => r.status === "could_not_check").length;
  if (bills.length === 0) return unread > 0 ? send({ status: "could_not_check", source: "congress" }) : send(none);
  return send({ status: "ok", words, congress, bills, unread });
}

/** "Who lobbied on the NO FAKES Act (S. 1367)?" for a short title, else "Who lobbied on H.R. 334?"; another Congress's bill names it. */
const searchQuestion = (label: string, title: string | null, congress: number, now: number): string => {
  const which = congress === now ? "" : ` in the ${ordinal(congress)} Congress`;
  return title && /\bAct( of \d{4})?$/.test(title) && title.length <= 80 ? `Who lobbied on the ${title.replace(/ of \d{4}$/, "").replace(/^the /i, "")} (${label})${which}?` : `Who lobbied on ${label}${which}?`;
};

export async function handleLearnBill(req: Request, deps: LearnBillDeps): Promise<Response> {
  const parsed = billShape.safeParse(await body(req));
  const ref = parsed.success ? parseBillId(parsed.data.bill) : null;
  const today = deps.today ?? easternDay();
  const now = currentCongress(today);
  if (!ref) return json(400, "Invalid request. bill: invalid.");
  if (ref.congress < LOADED_FROM || ref.congress > now) return json(400, `Only bills of the ${ordinal(LOADED_FROM)} to the ${ordinal(now)} Congress can be opened here.`);
  const ok = await paid(req, deps);
  if (ok instanceof Response) return ok;
  const nodeId = `bill:${ref.type}${ref.number}-${ref.congress}`;
  const stages = deps.stages(nodeId);
  if (!stages) return json(400, "Invalid request. bill: invalid.", ok.cookie);
  const [bill, lobbying] = await Promise.all([stages.bill, stages.lobbying]);
  if (bill.status === "none") return json(404, `Congress.gov has no ${billNumberLabel(ref.type, String(ref.number))} in the ${ordinal(ref.congress)} Congress.`, ok.cookie);
  const card = billCard({ nodeId, result: bill, lobbying, today });
  const walkBill = walkBillOf(card, nodeId);
  if (!walkBill) return json(400, "Invalid request. bill: invalid.", ok.cookie);
  const label = billNumberLabel(ref.type, String(ref.number));
  const input: WalkInput = {
    from: "bill",
    question: null,
    bill: walkBill,
    rows: lobbying.status === "ok" ? lobbying.rows : [],
    // A list lda.gov was too busy to finish is not every form on record (the CHIPS run, 2026-12-17).
    onRecord: lobbying.status === "ok" && !lobbying.busy ? lobbying.rows.length : null,
    searchCut: null,
    busy: lobbying.status === "ok" && lobbying.busy ? { ...lobbying.busy } : null,
    leftOff: 0,
    otherBills: [],
    none: bill.status !== "ok" || lobbying.status !== "ok" || lobbying.busy ? (lobbying.status === "not_counted" && lobbying.reason === "partial" ? "too_many" : "could_not_check") : "no_records",
    today,
    search: { href: `/?q=${encodeURIComponent(searchQuestion(label, walkBill.title, ref.congress, now))}`, label: "Search the records yourself" },
  };
  const story: LearnStory = walkStory(input);
  return new Response(JSON.stringify({ story }), { status: 200, headers: { ...NO_STORE, ...ok.cookie } });
}
