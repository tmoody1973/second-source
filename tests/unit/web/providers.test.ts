// The web calls behind "Has this been reported?" and "Check against the filings", against responses recorded from Monid on
// 2026-12-17 (Exa /search, TinyFish /free/fetch, Firecrawl /scrape). No live call: fetch is a fake that serves those fixtures.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readArticle } from "@/lib/web/article";
import { costOf, monidRun } from "@/lib/web/monid";
import { newsQuery, searchNews, webCaps } from "@/lib/web/search";

const fixture = (p: string) => JSON.parse(readFileSync(new URL(`../../fixtures/web/${p}`, import.meta.url), "utf8")) as { httpStatus: number; body: Record<string, unknown> };
const SEARCH = fixture("monid-exa-search.json");
const FETCH = fixture("monid-tinyfish-fetch.json");
const BLOCKED = fixture("monid-tinyfish-blocked.json");
const SCRAPE = fixture("monid-firecrawl-scrape.json");
const URL_ = "https://cryptobriefing.com/anthropic-lobbying-firm-linked-to-rubio/";

type Seen = { url: string; init: RequestInit; body: Record<string, unknown> | null };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
/** A fetch that answers from a queue and records each request. */
function fake(...answers: (Response | (() => Promise<Response>))[]) {
  const seen: Seen[] = [];
  const fetchImpl = (async (url: string | URL, init: RequestInit = {}) => {
    seen.push({ url: String(url), init, body: init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null });
    const next = answers.shift();
    if (!next) throw new Error("no answer queued");
    return typeof next === "function" ? next() : next;
  }) as typeof fetch;
  return { fetchImpl, seen, sleep: async () => {} };
}
const header = (s: Seen, name: string) => new Headers(s.init.headers).get(name);

describe("webCaps", () => {
  it("search needs Monid or Exa; checking an article needs Monid and its own id secret", () => {
    expect(webCaps({})).toEqual({ search: false, check: false, said: false });
    expect(webCaps({ exaKey: "x" })).toEqual({ search: true, check: false, said: false });
    expect(webCaps({ monidKey: "m" })).toEqual({ search: true, check: false, said: true });
    expect(webCaps({ monidKey: "m", resultSecret: "s" })).toEqual({ search: true, check: true, said: true });
    expect(webCaps({ monidKey: " " })).toEqual({ search: false, check: false, said: false });
  });
});

describe("newsQuery: built by code from the name on the map", () => {
  it("describes the page wanted, as Exa's docs ask", () => {
    expect(newsQuery("ANTHROPIC, PBC")).toBe("News article reporting on lobbying by ANTHROPIC, PBC");
  });
});

describe("monidRun", () => {
  it("polls a 202 run until it completes, and reads the cost Monid reported", async () => {
    const f = fake(json(202, { runId: "01ABC", status: "READY" }), json(200, { runId: "01ABC", status: "RUNNING" }), json(200, SEARCH.body));
    const r = await monidRun("k", "exa", "/search", { query: "q" }, { ...f, timeoutMs: 30_000 });
    expect(r).toMatchObject({ ok: true, costUsd: 0.004 });
    expect(f.seen.map((s) => s.url)).toEqual(["https://api.monid.ai/v1/run", "https://api.monid.ai/v1/runs/01ABC", "https://api.monid.ai/v1/runs/01ABC"]);
    expect(header(f.seen[0]!, "authorization")).toBe("Bearer k");
  });

  it("a completed run whose provider answered an error, a blocked run and a 408 are all failures", async () => {
    expect((await monidRun("k", "p", "/e", {}, { ...fake(json(200, { status: "COMPLETED", providerResponse: { httpStatus: 404 } })), timeoutMs: 1000 })).ok).toBe(false);
    expect((await monidRun("k", "p", "/e", {}, { ...fake(json(200, { status: "BLOCKED" })), timeoutMs: 1000 })).ok).toBe(false);
    expect(await monidRun("k", "p", "/e", {}, { ...fake(json(408, { code: 408 })), timeoutMs: 1000 })).toMatchObject({ ok: false, reason: "timeout" });
  });

  it("reports only a returned cost", () => {
    expect(costOf({ billing: { reportedCost: { value: 1000, unit: "MICRO_DOLLAR" } } })).toBe(0.001);
    expect(costOf({})).toBeNull();
  });
});

describe("searchNews", () => {
  it("through Monid: provider exa, /search, type lite, five news results, and what ran", async () => {
    const f = fake(json(200, SEARCH.body));
    const r = await searchNews("News article reporting on lobbying by ANTHROPIC, PBC", { monidKey: "k", exaKey: "e" }, f);
    expect(f.seen[0]!.body).toEqual({ provider: "exa", endpoint: "/search", input: { query: "News article reporting on lobbying by ANTHROPIC, PBC", type: "lite", numResults: 5, category: "news" } });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.hits).toHaveLength(5);
    expect(r.hits[0]).toEqual({ title: "Anthropic ramps up lobbying spending amid AI policy fights", url: "https://www.axios.com/2026/07/21/anthropic-ramps-up-lobbying-spending-ai-policy-fights", domain: "axios.com", date: "2026-07-21" });
    expect(r.ran).toMatchObject({ tool: "Exa", viaMonid: true, costUsd: 0.004, ok: true });
  });

  it("with only an Exa key: Exa direct, x-api-key, and the cost Exa returned", async () => {
    const f = fake(json(200, { results: [{ title: "T", url: "https://news.example.org/a", publishedDate: null }], costDollars: { total: 0.005 } }));
    const r = await searchNews("q", { exaKey: "e" }, f);
    expect(f.seen[0]!.url).toBe("https://api.exa.ai/search");
    expect(header(f.seen[0]!, "x-api-key")).toBe("e");
    expect(r).toMatchObject({ status: "ok", hits: [{ domain: "news.example.org", date: null }], ran: { tool: "Exa", viaMonid: false, costUsd: 0.005 } });
  });

  it("no results is 'none'; a failure is 'could_not_check', never zero", async () => {
    expect((await searchNews("q", { monidKey: "k" }, fake(json(200, { status: "COMPLETED", output: { results: [] } })))).status).toBe("none");
    expect((await searchNews("q", { monidKey: "k" }, fake(json(500, { code: 500 })))).status).toBe("could_not_check");
    expect((await searchNews("q", {}, fake())).status).toBe("could_not_check");
  });

  it("a completed run with no results array is could_not_check, never zero results (review I3)", async () => {
    for (const output of [{}, { data: [] }, null, { results: "none" }]) {
      expect((await searchNews("q", { monidKey: "k" }, fake(json(200, { status: "COMPLETED", output })))).status).toBe("could_not_check");
    }
    expect((await searchNews("q", { exaKey: "e" }, fake(json(200, { requestId: "x" })))).status).toBe("could_not_check");
  });

  it("a result whose link is not http(s) is left out", async () => {
    const r = await searchNews("q", { monidKey: "k" }, fake(json(200, { status: "COMPLETED", output: { results: [{ title: "x", url: "javascript:alert(1)" }, { title: "y", url: "https://ok.example/" }] } })));
    expect(r.status === "ok" && r.hits.map((h) => h.url)).toEqual(["https://ok.example/"]);
  });
});

describe("readArticle", () => {
  it("reads the page through TinyFish via Monid", async () => {
    const r = await readArticle(URL_, "k", fake(json(200, FETCH.body)));
    expect(r.status).toBe("ok");
    expect(r.status === "ok" && r.text).toContain("$740,000");
    expect(r.ran).toEqual([expect.objectContaining({ tool: "TinyFish", viaMonid: true, ok: true, costUsd: 0 })]);
  });

  it("a blocked fetch falls back once to Firecrawl", async () => {
    const f = fake(json(200, BLOCKED.body), json(200, SCRAPE.body));
    const r = await readArticle(URL_, "k", f);
    expect(f.seen[1]!.body).toEqual({ provider: "firecrawl", endpoint: "/scrape", input: { url: URL_, formats: ["markdown"], onlyMainContent: true } });
    expect(r.status).toBe("ok");
    expect(r.ran.map((x) => [x.tool, x.ok, x.costUsd])).toEqual([["TinyFish", false, 0], ["Firecrawl", true, 0.001]]);
  });

  it("a bot-check page is not the article", async () => {
    const bot = { ...FETCH.body, output: { results: [{ url: URL_, final_url: "https://cryptobriefing.com/blocked", title: "Robot or human?", text: "x".repeat(500) }], errors: [] } };
    const r = await readArticle(URL_, "k", fake(json(200, bot), json(200, { status: "COMPLETED", output: { success: false } })));
    expect(r.status).toBe("unreadable");
  });

  it("both readers failing is 'unreadable'", async () => {
    expect((await readArticle(URL_, "k", fake(json(200, BLOCKED.body), json(500, {})))).status).toBe("unreadable");
  });
});
