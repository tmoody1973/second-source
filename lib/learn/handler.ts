// Task 32c: "Type any topic". POST /api/learn/topic finds real bills of the current Congress whose title (or else text) holds
// the topic's words (GovInfo search), each shown as Congress.gov records it: title, number, latest action, sponsor. No model
// reads the topic or picks a bill: the person picks one. POST /api/learn/bill then loads that bill the way a bill question
// does (its Congress.gov record, every lobbying form that names it, amendments applied; lib/bill/load.ts) and builds the five
// screens from those forms in code. Each call counts one reply against the guest's and the network's daily caps, at no cost.
import { z } from "zod";
import { json } from "@/lib/ask/handler";
import { billCard } from "@/lib/bill/card";
import type { BillStages } from "@/lib/bill/load";
import type { Db } from "@/lib/db/client";
import { guestId, networkFor, type CookieReader } from "@/lib/limits/guest";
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
  /** Where the topic's words were found. */
  matched: "title" | "text";
};
export type TopicAnswer =
  | { status: "ok"; words: string[]; congress: number; bills: TopicBill[]; /** Bills found that Congress.gov did not describe just now. */ unread: number }
  | { status: "none"; words: string[]; congress: number }
  | { status: "could_not_check"; source: SourceName };

const topicShape = z.object({ topic: z.string().trim().min(2).max(120) });
const billShape = z.object({ bill: z.string().regex(/^[a-z]+\d+-\d+$/) });
const NO_STORE = { "content-type": "application/json", "cache-control": "no-store" };

async function paid(req: Request, deps: LearnDeps): Promise<{ cookie: HeadersInit } | Response> {
  const g = guestId(deps.cookies);
  const cookie: HeadersInit = g.setCookie ? { "set-cookie": g.setCookie } : {};
  const r = await charge(deps.db, { kind: "guest", id: g.id, network: networkFor(deps.cookies, req.headers, easternDay()) }, "tool");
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

export async function handleTopic(req: Request, deps: TopicDeps): Promise<Response> {
  const parsed = topicShape.safeParse(await body(req));
  if (!parsed.success) return json(400, "Type a topic of two to 120 characters.");
  const words = topicWords(parsed.data.topic);
  if (words.length === 0) return json(400, "Type a topic with at least one word that says what it is about, such as insulin prices.");
  const ok = await paid(req, deps);
  if (ok instanceof Response) return ok;
  const congress = currentCongress(deps.today ?? easternDay());
  const found = await deps.searchBills(words, congress);
  const send = (a: TopicAnswer) => new Response(JSON.stringify(a), { status: 200, headers: { ...NO_STORE, ...ok.cookie } });
  if (found.status === "could_not_check") return send({ status: "could_not_check", source: found.source });
  if (found.status === "none") return send({ status: "none", words, congress });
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
    }];
  });
  const unread = briefs.filter(({ r }) => r.status === "could_not_check").length;
  if (bills.length === 0) return unread > 0 ? send({ status: "could_not_check", source: "congress" }) : send({ status: "none", words, congress });
  return send({ status: "ok", words, congress, bills, unread });
}

/** "Who lobbied on the NO FAKES Act (S. 1367)?" for a short title, else "Who lobbied on H.R. 334?". */
const searchQuestion = (label: string, title: string | null): string =>
  title && /\bAct( of \d{4})?$/.test(title) && title.length <= 80 ? `Who lobbied on the ${title.replace(/ of \d{4}$/, "").replace(/^the /i, "")} (${label})?` : `Who lobbied on ${label}?`;

export async function handleLearnBill(req: Request, deps: LearnBillDeps): Promise<Response> {
  const parsed = billShape.safeParse(await body(req));
  const ref = parsed.success ? parseBillId(parsed.data.bill) : null;
  const today = deps.today ?? easternDay();
  const now = currentCongress(today);
  if (!ref) return json(400, "Invalid request. bill: invalid.");
  if (ref.congress !== now) return json(400, `Only bills of the current Congress, the ${ordinal(now)}, can be opened here.`);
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
    search: { href: `/?q=${encodeURIComponent(searchQuestion(label, walkBill.title))}`, label: "Search the records yourself" },
  };
  const story: LearnStory = walkStory(input);
  return new Response(JSON.stringify({ story }), { status: 200, headers: { ...NO_STORE, ...ok.cookie } });
}
