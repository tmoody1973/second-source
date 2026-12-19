// member_said through POST /api/tools: "What is <last name> saying about this bill?". Only for a sponsor or co-sponsor of a
// bill box on the guest's own map, joined on bioguide id; three Monid calls (their posts on X through Crawl4AI, their official
// website and the news through Exa), all web results. Posts count as theirs only from the account congress-legislators lists.
// Monid answers are the recorded 2026-12-17 ones (tests/fixtures/web); the post variants below are test rows, marked as such.
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { spendDaily } from "@/lib/db/schema";
import { createInvestigation, persistMap } from "@/lib/ask/persist";
import type { ToolSources } from "@/lib/agent/tools";
import { getBill, type CongressBill } from "@/lib/sources/congress";
import { handleTool } from "@/lib/tools/handler";
import type { WebEnv } from "@/lib/web/search";
import { clearWebCache } from "@/lib/web/tools";
import { jar } from "./ask-helpers";

const fixture = (p: string) => JSON.parse(readFileSync(new URL(`../../fixtures/${p}`, import.meta.url), "utf8"));
const X = fixture("web/monid-x-search-coons.json").body;
const SITE = fixture("web/monid-exa-coons-site.json").body;
const NEWS = fixture("web/monid-exa-search.json").body;
const OWNER = "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a11";
const STRANGER = "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a99";
const NODE = "bill:s1367-119";
const COONS = "C001088";
const KEY = "test-monid-key";

const route = (rec: Record<string, unknown>) => async (u: URL | RequestInfo) => {
  const p = new URL(String(u)).pathname;
  const part = p.endsWith("/actions") ? rec.actions : p.endsWith("/cosponsors") ? rec.cosponsors : p.endsWith("/committees") ? rec.committees : p.endsWith("/summaries") ? rec.summaries : p.endsWith("/titles") ? { titles: [], pagination: { count: 0 } } : rec.bill;
  return new Response(JSON.stringify(part));
};
let BILL: CongressBill;
const sources = (): ToolSources => ({
  searchFilings: async () => ({ status: "none", fetchedAt: "2026-12-17T00:00:00.000Z" }),
  getFiling: async () => ({ status: "could_not_check", source: "lda", reason: "timeout" }),
  getBill: async () => ({ status: "ok", rows: [BILL], fetchedAt: "2026-12-17T00:00:00.000Z" }),
  getReceipts: async () => ({ status: "none", fetchedAt: "2026-12-17T00:00:00.000Z" }),
});

let db: Db;
let investigationId: string;
beforeAll(async () => {
  vi.stubEnv("CONGRESS_API_KEY", "test-key-not-real");
  const r = await getBill({ congress: 119, type: "s", number: 1367 }, { fetchImpl: route(fixture("congress/s1367-119.json")) as typeof fetch });
  vi.unstubAllEnvs();
  if (r.status !== "ok") throw new Error("expected ok");
  BILL = r.rows[0] as CongressBill;
  db = await createTestDb();
  investigationId = await createInvestigation(db, `guest:${OWNER}`, { title: "t", startQuestion: "q", personSetting: "reporter" });
  await persistMap(db, investigationId, [{ id: NODE, kind: "bill", label: "S. 1367", tier: "ground_truth" }], []);
}, 120_000);
beforeEach(async () => {
  await db.delete(spendDaily);
  clearWebCache();
});

type Seen = { provider: string; endpoint: string; input: Record<string, unknown> };
/** Monid by provider and endpoint (the three calls run at once, so not in order); counts calls. */
function monid(answers: Partial<Record<"x" | "site" | "news", unknown>> = {}) {
  const seen: Seen[] = [];
  const fetchImpl = (async (_url: string | URL, init: RequestInit = {}) => {
    const body = JSON.parse(String(init.body)) as Seen;
    seen.push(body);
    const which = body.provider === "crawl4ai" ? "x" : (body.input.includeDomains as unknown[] | undefined) ? "site" : "news";
    const a = which in answers ? answers[which] : { x: X, site: SITE, news: NEWS }[which];
    return new Response(JSON.stringify(a), { status: 200 });
  }) as typeof fetch;
  return { fetchImpl, seen };
}
const call = (args: unknown, o: { guest?: string; env?: WebEnv; f?: ReturnType<typeof monid> } = {}) =>
  handleTool("member_said", new Request("http://localhost/api/tools/member_said", { method: "POST", body: JSON.stringify(args) }), {
    db, cookies: jar(o.guest ?? OWNER), sources: sources(), web: { env: o.env ?? { monidKey: KEY }, http: { fetchImpl: (o.f ?? monid()).fetchImpl, sleep: async () => {} } },
  });
const spent = async () => (await db.select().from(spendDaily).where(eq(spendDaily.who, `guest:${OWNER}`)))[0];

/** A test row: a recorded Coons post with its text, author, url or repost flag changed. */
const post = (over: Record<string, unknown>) => ({ ...X.output.rows[0], ...over });
const withRows = (rows: unknown[]) => ({ ...X, output: { ...X.output, rows } });

describe("member_said", () => {
  it("for the sponsor: his own X account since the bill was introduced, his official website, and the news, one charge", async () => {
    const f = monid();
    const res = await call({ investigationId, nodeId: NODE, bioguideId: COONS }, { f });
    expect(res.status).toBe(200);
    const body = await res.json();
    const x = f.seen.find((s) => s.provider === "crawl4ai")!;
    expect(x).toMatchObject({ endpoint: "/x/search", input: { query: "from:ChrisCoons since:2025-04-09", mode: "latest", limit: 100 } });
    const site = f.seen.find((s) => s.input.includeDomains)!;
    expect(site).toMatchObject({ provider: "exa", endpoint: "/search", input: { includeDomains: ["coons.senate.gov"], startPublishedDate: "2025-04-09T00:00:00.000Z", type: "lite" } });
    expect(String(site.input.query)).toContain("NO FAKES Act");
    const news = f.seen.find((s) => s.provider === "exa" && !s.input.includeDomains)!;
    expect(news.input).toMatchObject({ category: "news", startPublishedDate: "2025-04-09T00:00:00.000Z", type: "lite" });
    expect(String(news.input.query)).toContain("Coons");
    expect(f.seen).toHaveLength(3);

    expect(body.member).toBe("Sen. Christopher A. Coons");
    expect(body.since).toBe("2025-04-09");
    // The recorded posts name neither the bill's number nor its short title: none of them is shown.
    expect(body.posts).toMatchObject({ status: "none", handle: "ChrisCoons", items: [], read: { count: 4, from: "2026-12-17", to: "2026-12-17", partial: true }, ran: { tool: "Crawl4AI", viaMonid: true, costUsd: 0.00031 } });
    expect(body.site.status).toBe("ok");
    expect(body.site.domain).toBe("coons.senate.gov");
    // Of the five recorded pages on his site, only the 2025-04-09 reintroduction release names the bill in its title.
    expect(body.site.hits.map((h: { date: string }) => h.date)).toEqual(["2025-04-09"]);
    expect(body.site.hits[0].title).toContain("NO FAKES Act");
    expect(body.site.hits.every((h: { domain: string }) => h.domain === "coons.senate.gov")).toBe(true);
    expect(body.site.ran).toMatchObject({ tool: "Exa", viaMonid: true, costUsd: 0.004 });
    // The five recorded news results are about Anthropic's lobbying; none names Coons, so none is shown as his (review I7).
    expect(body.news).toMatchObject({ status: "none", hits: [], ran: { tool: "Exa", costUsd: 0.004 } });
    expect(await spent()).toMatchObject({ replies: 1, cents: 1 });
  });

  it("a news result is kept only when its title names the member (review I7)", async () => {
    const named = { ...NEWS, output: { ...NEWS.output, results: [{ title: "Test row: Coons on the NO FAKES Act", url: "https://news.example.org/a", publishedDate: "2025-05-01T00:00:00.000Z" }, ...NEWS.output.results] } };
    const body = await (await call({ investigationId, nodeId: NODE, bioguideId: COONS }, { f: monid({ news: named }) })).json();
    expect(body.news.status).toBe("ok");
    expect(body.news.hits.map((h: { title: string }) => h.title)).toEqual(["Test row: Coons on the NO FAKES Act"]);
  });

  it("a page with no date is left out: it cannot be shown to be from since the bill was introduced (review minor)", async () => {
    const undated = { ...SITE, output: { ...SITE.output, results: [{ title: "Test row: Coons on the NO FAKES Act", url: "https://www.coons.senate.gov/news/undated" }] } };
    const body = await (await call({ investigationId, nodeId: NODE, bioguideId: COONS }, { f: monid({ site: undated }) })).json();
    expect(body.site).toMatchObject({ status: "none", hits: [] });
  });

  it("keeps only his own posts that name the bill, never reposts or another account's, with the date and link", async () => {
    const f = monid({
      x: withRows([
        post({ id: "1", text: "Test row: the NO FAKES Act protects voices.", url: "https://x.com/ChrisCoons/status/1", created: "2025-05-01T12:00:00Z" }),
        post({ id: "2", text: "Test row: S. 1367 had a hearing.", url: "https://twitter.com/chriscoons/status/2", created: "2025-06-02T12:00:00Z" }),
        post({ id: "3", text: "Test row: the NO FAKES Act.", is_repost: true, url: "https://x.com/ChrisCoons/status/3" }),
        post({ id: "4", text: "Test row: S. 1367.", author: "SomeoneElse", url: "https://x.com/SomeoneElse/status/4" }),
        post({ id: "5", text: "Test row: S. 1367.", url: "https://x.com/SomeoneElse/status/5" }),
        post({ id: "6", text: "Test row: S. 1368 and a fake act.", url: "https://x.com/ChrisCoons/status/6" }),
        post({ id: "7", text: "Test row: NO FAKES Act.", url: "javascript:alert(1)" }),
      ]),
    });
    const body = await (await call({ investigationId, nodeId: NODE, bioguideId: COONS }, { f })).json();
    expect(body.posts.status).toBe("ok");
    expect(body.posts.items).toEqual([
      { text: "Test row: S. 1367 had a hearing.", url: "https://twitter.com/chriscoons/status/2", date: "2025-06-02" },
      { text: "Test row: the NO FAKES Act protects voices.", url: "https://x.com/ChrisCoons/status/1", date: "2025-05-01" },
    ]);
    expect(body.posts.read.count).toBe(7);
  });

  it("a post from before the bill was introduced, or with no date, is left out even when it names the bill (Task 28 recency)", async () => {
    const f = monid({
      x: withRows([
        post({ id: "1", text: "Test row: the NO FAKES Act, last Congress.", url: "https://x.com/ChrisCoons/status/1", created: "2024-07-31T12:00:00Z" }),
        post({ id: "2", text: "Test row: the NO FAKES Act, undated.", url: "https://x.com/ChrisCoons/status/2", created: null }),
        post({ id: "3", text: "Test row: S. 1367 is introduced.", url: "https://x.com/ChrisCoons/status/3", created: "2025-04-09T15:00:00Z" }),
      ]),
    });
    const body = await (await call({ investigationId, nodeId: NODE, bioguideId: COONS }, { f })).json();
    expect(body.posts.items).toEqual([{ text: "Test row: S. 1367 is introduced.", url: "https://x.com/ChrisCoons/status/3", date: "2025-04-09" }]);
    expect(body.posts.read).toMatchObject({ count: 3, from: "2024-07-31", to: "2025-04-09" });
  });

  it("X matches by the handle congress-legislators lists: the recorded crawl4ai reply carries no numeric account id to match", () => {
    // The Task 28 brief asked for twitter_id against author.user_id. Crawl4AI's /x/search rows (monid inspect, 2026-12-18)
    // carry the handle as `author` and no account id, so the handle from congress-legislators is the only identity there is.
    for (const row of X.output.rows as Record<string, unknown>[]) {
      expect(Object.keys(row).filter((k) => /user_?id|author_id/i.test(k))).toEqual([]);
      expect(row.author).toBe("ChrisCoons");
    }
  });

  it("a website result from another domain, or whose title does not name the bill, is left out of the website group", async () => {
    const foreign = { ...SITE, output: { ...SITE.output, results: [{ title: "Test row: the NO FAKES Act", url: "https://example.org/coons", publishedDate: "2025-05-01T00:00:00.000Z" }, { title: "Test row: another bill", url: "https://www.coons.senate.gov/news/x", publishedDate: "2025-05-01T00:00:00.000Z" }] } };
    const body = await (await call({ investigationId, nodeId: NODE, bioguideId: COONS }, { f: monid({ site: foreign }) })).json();
    expect(body.site).toMatchObject({ status: "none", hits: [] });
  });

  it("a call that fails says could not check for that group only, and is not cached", async () => {
    const f = monid({ x: { status: "FAILED" } });
    const body = await (await call({ investigationId, nodeId: NODE, bioguideId: COONS }, { f })).json();
    expect(body.posts).toMatchObject({ status: "could_not_check", items: [] });
    expect(body.site.status).toBe("ok");
    await call({ investigationId, nodeId: NODE, bioguideId: COONS }, { f });
    expect(f.seen).toHaveLength(6);
  });

  it("the same member again is served from the cache: no new calls", async () => {
    const f = monid();
    await call({ investigationId, nodeId: NODE, bioguideId: COONS }, { f });
    const again = await (await call({ investigationId, nodeId: NODE, bioguideId: COONS }, { f })).json();
    expect(f.seen).toHaveLength(3);
    expect(again.savedAt).toEqual(expect.any(String));
  });

  it("a co-sponsor is searched under their own account", async () => {
    const co = BILL.cosponsors[0]!;
    const f = monid({ x: withRows([]) });
    const body = await (await call({ investigationId, nodeId: NODE, bioguideId: co.bioguideId }, { f })).json();
    expect(body.member).not.toBe("Sen. Christopher A. Coons");
    const x = f.seen.find((s) => s.provider === "crawl4ai");
    if (x) expect(String(x.input.query)).not.toContain("ChrisCoons");
    else expect(body.posts.status).toBe("no_account");
  });

  it("refuses a member who is not a sponsor or co-sponsor of the bill, a box not on the map, or no Monid key: nothing called or charged", async () => {
    const f = monid();
    expect((await call({ investigationId, nodeId: NODE, bioguideId: "A000360" }, { f })).status).toBe(404);
    expect((await call({ investigationId, nodeId: NODE, bioguideId: COONS }, { f, guest: STRANGER })).status).toBe(404);
    expect((await call({ investigationId, nodeId: "bill:s1-119", bioguideId: COONS }, { f })).status).toBe(404);
    expect((await call({ investigationId, nodeId: NODE, bioguideId: COONS }, { f, env: { exaKey: "x" } })).status).toBe(404);
    expect((await call({ investigationId, nodeId: NODE, bioguideId: "coons" }, { f })).status).toBe(400);
    expect(f.seen).toHaveLength(0);
    expect(await spent()).toBeUndefined();
  });
});
