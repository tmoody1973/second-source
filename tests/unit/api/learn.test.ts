// Task 32c: "Type any topic". The topic finds real bills of the current Congress (GovInfo search) shown as Congress.gov records
// them; nothing is taught until a bill is picked; the picked bill is loaded the way a bill question is, and its five screens are
// built from every form that names it. Real record: S. 1367's Congress.gov detail. Each call counts one reply, at no cost.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { BillLobbying, BillResult } from "@/lib/bill/card";
import { createTestDb, type Db } from "@/lib/db/client";
import { handleLearnBill, handleTopic, type TopicAnswer } from "@/lib/learn/handler";
import type { BillSearch } from "@/lib/bills/search";
import type { LearnStory } from "@/lib/learn/types";
import { GUEST_DAILY_REPLIES } from "@/lib/limits/config";
import { getBill, getBillBrief, type CongressBill } from "@/lib/sources/congress";
import type { BillHit } from "@/lib/sources/govinfo";
import type { SourceResult } from "@/lib/sources/result";
import { BILL_ROWS } from "./learn-rows";
import { jar, spentRow } from "./ask-helpers";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
}, 60_000);

const TODAY = "2026-12-17";
let n = 0;
const guest = () => `5c2e1f63-9e2f-4a5b-8b68-1e7d3c9f${String(++n).padStart(4, "0")}`;
const req = (url: string, body: unknown) => new Request(`http://localhost${url}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const fixture = JSON.parse(readFileSync("tests/fixtures/congress/s1367-119.json", "utf8")) as Record<string, unknown>;
const route = async (u: URL | RequestInfo) => {
  const p = new URL(String(u)).pathname;
  const part = p.endsWith("/actions") ? fixture.actions : p.endsWith("/cosponsors") ? fixture.cosponsors : p.endsWith("/committees") ? fixture.committees : p.endsWith("/summaries") ? fixture.summaries : p.endsWith("/titles") ? { titles: [], pagination: { count: 0 } } : fixture.bill;
  return new Response(JSON.stringify(part));
};
vi.stubEnv("CONGRESS_API_KEY", "test-key-not-real");

const HITS: BillHit[] = [{ congress: 119, type: "s", number: 1367, matched: "title" }];
const topic = (g: string, t: unknown, search: () => Promise<SourceResult<BillHit>> = async () => ({ status: "ok", rows: HITS, fetchedAt: "x" })) => {
  const searchBills = vi.fn(search);
  return {
    searchBills,
    res: handleTopic(req("/api/learn/topic", { topic: t }), { db, cookies: jar(g), today: TODAY, searchBills, getBillBrief: (b) => getBillBrief(b, { fetchImpl: route as typeof fetch }) }),
  };
};
async function s1367(): Promise<CongressBill> {
  const r = await getBill({ congress: 119, type: "s", number: 1367 }, { fetchImpl: route as typeof fetch });
  if (r.status !== "ok") throw new Error("expected ok");
  return r.rows[0] as CongressBill;
}
const learnBill = (g: string, bill: string, bills: Promise<BillResult>, lobbying: Promise<BillLobbying>) =>
  handleLearnBill(req("/api/learn/bill", { bill }), { db, cookies: jar(g), today: TODAY, stages: () => ({ bill: bills, lobbying }) });

describe("POST /api/learn/topic", () => {
  it("shows each candidate as Congress.gov records it: number, title, latest action, sponsor, page", async () => {
    const g = guest();
    const { res, searchBills } = topic(g, "  deepfakes of voices and likeness ");
    const a = (await (await res).json()) as TopicAnswer;
    expect(searchBills).toHaveBeenCalledWith(["deepfakes", "voices", "likeness"], 119);
    expect(a).toEqual({
      status: "ok", words: ["deepfakes", "voices", "likeness"], congress: 119, unread: 0,
      bills: [{ id: "s1367-119", label: "S. 1367", title: "NO FAKES Act of 2025", latest: "April 9, 2025: Read twice and referred to the Committee on the Judiciary.", sponsor: "Sen. Coons, Christopher A. [D-DE]", url: "https://www.congress.gov/bill/119th-congress/senate-bill/1367", matched: "title", congress: 119, law: null }],
    });
    expect((await spentRow(db, `guest:${g}`))?.replies).toBe(1);
  });

  it("says no bills found, or could not check, and never guesses", async () => {
    const none = (await (await topic(guest(), "zzqx", async () => ({ status: "none", fetchedAt: "x" })).res).json()) as TopicAnswer;
    expect(none).toEqual({ status: "none", words: ["zzqx"], congress: 119, titlesFrom: 117 });
    const down = (await (await topic(guest(), "insulin", async () => ({ status: "could_not_check", source: "govinfo", reason: "server_error" })).res).json()) as TopicAnswer;
    expect(down).toEqual({ status: "could_not_check", source: "govinfo" });
  });

  it("refuses an empty or wordless topic without charging, and stops at the daily cap", async () => {
    const g = guest();
    expect((await topic(g, "").res).status).toBe(400);
    expect((await topic(g, "the of").res).status).toBe(400);
    expect(await spentRow(db, `guest:${g}`)).toBeUndefined();
    for (let i = 0; i < GUEST_DAILY_REPLIES; i++) await topic(g, "insulin").res;
    expect((await topic(g, "insulin").res).status).toBe(429);
  });
});

describe("POST /api/learn/topic, by loaded bill titles first", () => {
  it("answers from every loaded Congress's titles, charges nothing and never asks GovInfo", async () => {
    const g = guest();
    const searchBills = vi.fn();
    const searchTitles = vi.fn(async (): Promise<BillSearch> => ({
      status: "ok", phrase: "insulin", words: ["insulin"],
      bills: [{ id: "hr6833-117", congress: 117, type: "hr", number: 6833, label: "H.R. 6833", title: "Continuing Appropriations and Ukraine Supplemental Appropriations Act, 2023", matchedTitle: "Affordable Insulin Now Act", match: "all_words", law: "Public Law 117-180", latest: { date: "2022-09-30", text: "Became Public Law No: 117-180." }, sponsor: "Rep. Craig, Angie [D-MN-2]", url: "https://www.congress.gov/bill/117th-congress/house-bill/6833", related: [] }],
    }));
    const res = await handleTopic(req("/api/learn/topic", { topic: "insulin" }), { db, cookies: jar(g), today: TODAY, searchTitles, searchBills, getBillBrief: vi.fn() });
    expect(await res.json()).toEqual({
      status: "ok", words: ["insulin"], congress: null, unread: 0,
      bills: [{ id: "hr6833-117", label: "H.R. 6833", title: "Continuing Appropriations and Ukraine Supplemental Appropriations Act, 2023", latest: "September 30, 2022: Became Public Law No: 117-180.", sponsor: "Rep. Craig, Angie [D-MN-2]", url: "https://www.congress.gov/bill/117th-congress/house-bill/6833", matched: "title", congress: 117, law: "Public Law 117-180" }],
    });
    expect(searchBills).not.toHaveBeenCalled();
    expect(await spentRow(db, `guest:${g}`)).toBeUndefined();
  });
});

// Decision 052: with an embedder the title search also searches by meaning, a paid call, so the topic counts one reply up front,
// once, whether the titles answer or GovInfo runs after; a guest whose day is used up is refused before the embedding call.
describe("POST /api/learn/topic, with the search by meaning", () => {
  const titles = (r: BillSearch) => vi.fn(async (): Promise<BillSearch> => r);
  const meaningHit: BillSearch = {
    status: "ok", phrase: "TikTok ban", words: ["tiktok", "ban"], meaning: "checked",
    bills: [{ id: "hr7521-118", congress: 118, type: "hr", number: 7521, label: "H.R. 7521", title: "Protecting Americans from Foreign Adversary Controlled Applications Act", matchedTitle: null, match: "meaning", law: null, latest: null, sponsor: null, url: "https://www.congress.gov/bill/118th-congress/house-bill/7521", related: [] }],
  };
  const embed = vi.fn(async () => ({ vector: [0], costUsd: null }));

  it("counts one reply when the titles answer, and labels a meaning match as one", async () => {
    const g = guest();
    const res = await handleTopic(req("/api/learn/topic", { topic: "TikTok ban" }), { db, cookies: jar(g), today: TODAY, embed, searchTitles: titles(meaningHit), searchBills: vi.fn(), getBillBrief: vi.fn() });
    expect(await res.json()).toMatchObject({ status: "ok", meaning: "checked", bills: [{ id: "hr7521-118", matched: "meaning" }] });
    expect(await spentRow(db, `guest:${g}`)).toMatchObject({ replies: 1, cents: 0 });
  });

  it("counts one reply, not two, when nothing is found and GovInfo is asked after, and says the meaning search did not answer", async () => {
    const g = guest();
    const searchBills = vi.fn(async (): Promise<SourceResult<BillHit>> => ({ status: "none", fetchedAt: "x" }));
    const none: BillSearch = { status: "none", phrase: "zzqx", words: ["zzqx"], missing: ["zzqx"], meaning: "unavailable" };
    const res = await handleTopic(req("/api/learn/topic", { topic: "zzqx" }), { db, cookies: jar(g), today: TODAY, embed, searchTitles: titles(none), searchBills, getBillBrief: vi.fn() });
    expect(await res.json()).toEqual({ status: "none", words: ["zzqx"], congress: 119, titlesFrom: 117, meaning: "unavailable" });
    expect(searchBills).toHaveBeenCalledTimes(1);
    expect(await spentRow(db, `guest:${g}`)).toMatchObject({ replies: 1 });
  });

  it("refuses a guest whose day is used up before any search or embedding call", async () => {
    const g = guest();
    for (let i = 0; i < GUEST_DAILY_REPLIES; i++) await handleTopic(req("/api/learn/topic", { topic: "TikTok ban" }), { db, cookies: jar(g), today: TODAY, embed, searchTitles: titles(meaningHit), searchBills: vi.fn(), getBillBrief: vi.fn() });
    const searchTitles = titles(meaningHit);
    const res = await handleTopic(req("/api/learn/topic", { topic: "TikTok ban" }), { db, cookies: jar(g), today: TODAY, embed, searchTitles, searchBills: vi.fn(), getBillBrief: vi.fn() });
    expect(res.status).toBe(429);
    expect(searchTitles).not.toHaveBeenCalled();
  });
});

describe("POST /api/learn/bill", () => {
  it("builds the five screens from every form that names the picked bill", async () => {
    const res = await learnBill(guest(), "s1367-119", s1367().then((bill) => ({ status: "ok", bill, fetchedAt: "2026-12-17T10:00:00.000Z" })), Promise.resolve({ status: "ok", rows: BILL_ROWS, searched: ['"S. 1367"'] }));
    expect(res.status).toBe(200);
    const { story } = (await res.json()) as { story: LearnStory };
    expect(story.heading).toBe("S. 1367: NO FAKES Act of 2025");
    expect(story.ask).toBe("How many companies and groups lobbied on it?");
    expect(story.count.forms).toBe(BILL_ROWS.length);
    expect(story.count.shown).toBeNull();
    expect(story.bill?.summary).toMatch(/^This bill creates a federal intellectual property right/);
    expect(story.search).toEqual({ href: `/?q=${encodeURIComponent("Who lobbied on the NO FAKES Act (S. 1367)?")}`, label: "Search the records yourself", bill: "s1367-119" });
  });

  it("a bill no form names is no records found; a count that did not finish is could not check; too many is said", async () => {
    const ok = s1367().then((bill): BillResult => ({ status: "ok", bill, fetchedAt: "2026-12-17T10:00:00.000Z" }));
    const empty = (await (await learnBill(guest(), "s1367-119", ok, Promise.resolve({ status: "ok", rows: [], searched: [] }))).json()) as { story: LearnStory };
    expect(empty.story.empty).toMatch(/^No records found\. No lobbying form the app checked names S\. 1367/);
    const late = (await (await learnBill(guest(), "s1367-119", ok, Promise.resolve({ status: "not_counted", reason: "late" }))).json()) as { story: LearnStory };
    expect(late.story.empty).toMatch(/^Could not check\./);
    const many = (await (await learnBill(guest(), "s1367-119", ok, Promise.resolve({ status: "not_counted", reason: "partial" }))).json()) as { story: LearnStory };
    expect(many.story.empty).toMatch(/^Too many forms name S\. 1367/);
    // lda.gov too busy to answer every page (the CHIPS run, 2026-12-17): part was read, and the story says so.
    const part = (await (await learnBill(guest(), "s1367-119", ok, Promise.resolve({ status: "ok", rows: [], searched: [], busy: { read: 25, of: 508 } }))).json()) as { story: LearnStory };
    expect(part.story.empty).toMatch(/^Could not check\./);
  });

  it("only bills of the loaded Congresses (117th to today's), and only real ids", async () => {
    const never = new Promise<never>(() => {});
    expect((await learnBill(guest(), "s1367-116", never, never)).status).toBe(400);
    expect((await learnBill(guest(), "s1367-120", never, never)).status).toBe(400);
    expect((await learnBill(guest(), "bogus", never, never)).status).toBe(400);
    expect((await learnBill(guest(), "s1-119", Promise.resolve({ status: "none" }), Promise.resolve({ status: "not_counted", reason: "could_not_check" }))).status).toBe(404);
  });
});
