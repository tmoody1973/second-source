// web_coverage and check_article through POST /api/tools (Task 26): the box must be on the guest's own map, the query is built
// from the box's filings, the browser hands back only an id the server issued, and nothing is written to the map.
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { edges, leads, nodes, spendDaily } from "@/lib/db/schema";
import { recordLeadHunts } from "@/lib/leads/hunts";
import { createInvestigation, persistMap } from "@/lib/ask/persist";
import type { ToolSources } from "@/lib/agent/tools";
import type { RecordRef } from "@/lib/domain";
import { putRecords, type SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";
import { handleTool } from "@/lib/tools/handler";
import { resultId } from "@/lib/web/ids";
import type { WebEnv } from "@/lib/web/search";
import { clearWebCache } from "@/lib/web/tools";
import { jar } from "./ask-helpers";
import { appendLog, readLog } from "@/lib/share/log";

const fixture = (p: string) => JSON.parse(readFileSync(new URL(`../../fixtures/web/${p}`, import.meta.url), "utf8"));
const FILINGS = fixture("continental-anthropic-filings.json") as LdaFiling[];
const SEARCH = fixture("monid-exa-search.json").body;
const FETCH = fixture("monid-tinyfish-fetch.json").body;
const OWNER = "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a11";
const STRANGER = "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a99";
const NODE = "client:66450";
const KEY = "test-monid-key";
const SECRET = "test-web-result-secret-0123456789abcdef";
const noSources: ToolSources = {
  searchFilings: async () => ({ status: "none", fetchedAt: "2026-12-14T00:00:00.000Z" }),
  getFiling: async () => ({ status: "could_not_check", source: "lda", reason: "timeout" }),
  getBill: async () => ({ status: "none", fetchedAt: "2026-12-14T00:00:00.000Z" }),
  getReceipts: async () => ({ status: "none", fetchedAt: "2026-12-14T00:00:00.000Z" }),
};

let db: Db;
let investigationId: string;
beforeAll(async () => {
  db = await createTestDb();
  await putRecords(db, FILINGS.map((f): SourceRecord => ({ ref: `lda:${f.filing_uuid}` as RecordRef, source: "lda", nativeId: f.filing_uuid, url: String(f.filing_document_url), fetchedAt: "2026-12-14T00:00:00.000Z", payload: f })));
  investigationId = await createInvestigation(db, `guest:${OWNER}`, { title: "t", startQuestion: "q", personSetting: "reporter" });
  await persistMap(db, investigationId, [{ id: NODE, kind: "organization", label: "ANTHROPIC, PBC", tier: "ground_truth" }], []);
}, 120_000);
beforeEach(async () => {
  await db.delete(spendDaily);
  clearWebCache();
});

/** A fetch that serves queued answers and counts calls. */
function fakeFetch(...answers: unknown[]) {
  const seen: { url: string; body: unknown }[] = [];
  const fetchImpl = (async (url: string | URL, init: RequestInit = {}) => {
    seen.push({ url: String(url), body: init.body ? JSON.parse(String(init.body)) : null });
    const next = answers.shift();
    if (next === undefined) throw new Error("unexpected fetch");
    return new Response(JSON.stringify(next), { status: 200 });
  }) as typeof fetch;
  return { fetchImpl, seen };
}
const call = (name: string, args: unknown, o: { guest?: string; env?: WebEnv; f?: ReturnType<typeof fakeFetch> } = {}) =>
  handleTool(name, new Request(`http://localhost/api/tools/${name}`, { method: "POST", body: JSON.stringify(args) }), {
    db, cookies: jar(o.guest ?? OWNER), sources: noSources, web: { env: o.env ?? { monidKey: KEY, resultSecret: SECRET }, http: { fetchImpl: (o.f ?? fakeFetch()).fetchImpl, sleep: async () => {} } },
  });
const spent = async () => (await db.select().from(spendDaily).where(eq(spendDaily.who, `guest:${OWNER}`)))[0];

describe("web_coverage", () => {
  it("searches news for the name the filings give the box, and returns results with ids", async () => {
    const f = fakeFetch(SEARCH);
    const res = await call("web_coverage", { investigationId, nodeId: NODE }, { f });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(f.seen[0]!.body).toMatchObject({ provider: "exa", endpoint: "/search", input: { query: "News article reporting on lobbying by ANTHROPIC, PBC" } });
    expect(body).toMatchObject({ status: "ok", subject: "ANTHROPIC, PBC", ran: { tool: "Exa", viaMonid: true, costUsd: 0.004 } });
    expect(body.results).toHaveLength(5);
    expect(body.results[0].id).toEqual(expect.any(String));
    expect(await spent()).toMatchObject({ replies: 1, cents: 1 });
  });

  it("the same search again is served from the cache: no second call", async () => {
    const f = fakeFetch(SEARCH);
    await call("web_coverage", { investigationId, nodeId: NODE }, { f });
    const again = await (await call("web_coverage", { investigationId, nodeId: NODE }, { f })).json();
    expect(f.seen).toHaveLength(1);
    expect(again.savedAt).toEqual(expect.any(String));
  });

  it("a completed search with no results array is not cached: the next click searches again", async () => {
    const f = fakeFetch({ status: "COMPLETED", output: {} }, SEARCH);
    expect((await (await call("web_coverage", { investigationId, nodeId: NODE }, { f })).json()).status).toBe("could_not_check");
    expect((await (await call("web_coverage", { investigationId, nodeId: NODE }, { f })).json()).status).toBe("ok");
    expect(f.seen).toHaveLength(2);
  });

  it("a failed search is not cached and says could_not_check", async () => {
    const f = fakeFetch({ status: "FAILED" });
    const body = await (await call("web_coverage", { investigationId, nodeId: NODE }, { f })).json();
    expect(body.status).toBe("could_not_check");
  });

  it("with only an Exa key, results carry no id: articles cannot be checked", async () => {
    const f = fakeFetch({ results: [{ title: "T", url: "https://a.example/x", publishedDate: "2026-01-02T00:00:00Z" }] });
    const body = await (await call("web_coverage", { investigationId, nodeId: NODE }, { f, env: { exaKey: "e" } })).json();
    expect(body.results[0]).toMatchObject({ domain: "a.example", id: null });
    expect(body.ran.viaMonid).toBe(false);
  });

  it("a box that is not on the guest's map, or another guest's map, is 404 and costs nothing", async () => {
    expect((await call("web_coverage", { investigationId, nodeId: "client:1" })).status).toBe(404);
    expect((await call("web_coverage", { investigationId, nodeId: NODE }, { guest: STRANGER })).status).toBe(404);
    expect(await spent()).toBeUndefined();
  });

  it("a lead's button searches for the lead's subject; a lead this guest's hunt did not raise is 404", async () => {
    const [lead] = await db.insert(leads).values({ patternId: "revolving_door", subjectNode: NODE }).returning({ id: leads.id });
    expect((await call("web_coverage", { investigationId, leadId: lead!.id })).status).toBe(404);
    expect(await spent()).toBeUndefined();
    await recordLeadHunts(db, investigationId, [lead!.id], [FILINGS[0]!.filing_uuid]);
    const f = fakeFetch(SEARCH);
    const body = await (await call("web_coverage", { investigationId, leadId: lead!.id }, { f })).json();
    expect(body).toMatchObject({ status: "ok", subject: "ANTHROPIC, PBC" });
  });

  it("with no web key the tool is 404", async () => {
    expect((await call("web_coverage", { investigationId, nodeId: NODE }, { env: {} })).status).toBe(404);
  });

  it("takes exactly one of nodeId and leadId", async () => {
    expect((await call("web_coverage", { investigationId })).status).toBe(400);
    expect((await call("web_coverage", { investigationId, nodeId: NODE, leadId: OWNER })).status).toBe(400);
  });
});

describe("a firm and the client it lobbies for, both on the map, are searched together (Task 27)", () => {
  // Live 2026-12-17: the Continental Strategy box alone found its other clients' stories (Albania, Kazakhstan, ASU); the firm
  // and Anthropic together found the $740,000 story four times out of five. A pair's story is about the line, not either box.
  const FIRM = "registrant:401106285";
  const PAIR = "News article reporting on lobbying by CONTINENTAL STRATEGY, LLC for ANTHROPIC, PBC";
  let inv: string;
  beforeEach(async () => {
    inv = await createInvestigation(db, `guest:${OWNER}`, { title: "t", startQuestion: "Who lobbies for Anthropic?", personSetting: "reporter" });
    await persistMap(db, inv, [{ id: NODE, kind: "organization", label: "ANTHROPIC, PBC", tier: "ground_truth" }, { id: FIRM, kind: "lobbying_firm", label: "CONTINENTAL STRATEGY, LLC", tier: "ground_truth" }], []);
  });

  it("the firm's box searches for the firm and its one client on this map", async () => {
    const f = fakeFetch(SEARCH);
    const body = await (await call("web_coverage", { investigationId: inv, nodeId: FIRM }, { f })).json();
    expect(f.seen[0]!.body).toMatchObject({ input: { query: PAIR } });
    expect(body).toMatchObject({ query: PAIR, subject: "CONTINENTAL STRATEGY, LLC" });
  });

  it("the client's box searches the same pair, so the second press is served from the first", async () => {
    await call("web_coverage", { investigationId: inv, nodeId: FIRM }, { f: fakeFetch(SEARCH) });
    const f = fakeFetch();
    const body = await (await call("web_coverage", { investigationId: inv, nodeId: NODE }, { f })).json();
    expect(body).toMatchObject({ query: PAIR, subject: "ANTHROPIC, PBC" });
    expect(body.savedAt).toEqual(expect.any(String));
    expect(f.seen).toHaveLength(0);
  });

  it("a box whose counterpart is not on this map keeps its own name only", async () => {
    const f = fakeFetch(SEARCH);
    await call("web_coverage", { investigationId, nodeId: NODE }, { f });
    expect(f.seen[0]!.body).toMatchObject({ input: { query: "News article reporting on lobbying by ANTHROPIC, PBC" } });
  });
});

describe("check_article", () => {
  const URL_ = "https://cryptobriefing.com/anthropic-lobbying-firm-linked-to-rubio/";

  it("reads the article and compares it with the box's filings in code; nothing is added to the map", async () => {
    const before = { nodes: (await db.select().from(nodes)).length, edges: (await db.select().from(edges)).length };
    const f = fakeFetch(FETCH);
    const res = await call("check_article", { investigationId, nodeId: NODE, resultId: resultId(SECRET, NODE, URL_) }, { f });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(f.seen[0]!.body).toEqual({ provider: "tinyfish", endpoint: "/free/fetch", input: { urls: [URL_] } });
    expect(body).toMatchObject({ status: "ok", domain: "cryptobriefing.com", checked: { subject: "ANTHROPIC, PBC", filings: 7, reports: 6 } });
    expect(body.rows.find((r: { article: string }) => r.article.includes("$740,000"))).toMatchObject({ state: "matches" });
    expect({ nodes: (await db.select().from(nodes)).length, edges: (await db.select().from(edges)).length }).toEqual(before);
  });

  it("an id the server did not issue, or issued for another box, is 400 and fetches nothing", async () => {
    const f = fakeFetch();
    const forged = `${Buffer.from("http://169.254.169.254/latest").toString("base64url")}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;
    expect((await call("check_article", { investigationId, nodeId: NODE, resultId: forged }, { f })).status).toBe(400);
    expect((await call("check_article", { investigationId, nodeId: NODE, resultId: resultId(SECRET, "client:1", URL_) }, { f })).status).toBe(400);
    expect((await call("check_article", { investigationId, nodeId: NODE, resultId: resultId("another-key", NODE, URL_) }, { f })).status).toBe(400);
    // Security review minor 3: ids are signed with their own secret, never the Monid API key.
    expect((await call("check_article", { investigationId, nodeId: NODE, resultId: resultId(KEY, NODE, URL_) }, { f })).status).toBe(400);
    expect(f.seen).toHaveLength(0);
    expect(await spent()).toBeUndefined();
  });

  it("without a Monid key, or without WEB_RESULT_SECRET, the tool is 404", async () => {
    expect((await call("check_article", { investigationId, nodeId: NODE, resultId: resultId(SECRET, NODE, URL_) }, { env: { exaKey: "e", resultSecret: SECRET } })).status).toBe(404);
    expect((await call("check_article", { investigationId, nodeId: NODE, resultId: resultId(KEY, NODE, URL_) }, { env: { monidKey: KEY } })).status).toBe(404);
  });
});

describe("a web reply is saved with the box's request, so a share can show it (Task 27)", () => {
  const URL_ = "https://cryptobriefing.com/anthropic-lobbying-firm-linked-to-rubio/";
  let inv: string;
  beforeEach(async () => {
    inv = await createInvestigation(db, `guest:${OWNER}`, { title: "t", startQuestion: "Who lobbies for Anthropic?", personSetting: "reporter" });
    await persistMap(db, inv, [{ id: NODE, kind: "organization", label: "ANTHROPIC, PBC", tier: "ground_truth" }], []);
    await appendLog(db, { investigationId: inv, kind: "first", nodeId: null, person: "reporter", events: [{ type: "statements", target: "map", text: "root = Stack([])" }], startedAt: new Date(Date.now() - 2000) });
    await appendLog(db, { investigationId: inv, kind: "panel", nodeId: NODE, person: "reporter", events: [{ type: "statements", target: "panel", text: 'panel = Panel("A", [])' }], startedAt: new Date(Date.now() - 1000) });
  });

  it("a search and an article check land on the box's own panel request, without the investigation id", async () => {
    await call("web_coverage", { investigationId: inv, nodeId: NODE }, { f: fakeFetch(SEARCH) });
    const res = await call("check_article", { investigationId: inv, nodeId: NODE, resultId: resultId(SECRET, NODE, URL_) }, { f: fakeFetch(FETCH) });
    const log = await readLog(db, `guest:${OWNER}`, inv);
    const panelSeg = log!.segments.find((s) => s.kind === "panel")!;
    expect(panelSeg.events.map((e) => e.type)).toEqual(["statements"]);
    expect(panelSeg.web?.map((w) => [w.tool, w.args])).toEqual([["web_coverage", { nodeId: NODE }], ["check_article", { nodeId: NODE, resultId: resultId(SECRET, NODE, URL_) }]]);
    expect(panelSeg.web?.[1]!.reply).toEqual(await res.json());
    expect(log!.segments.find((s) => s.kind === "first")!.web ?? []).toEqual([]);
  });

  it("a refused press saves nothing", async () => {
    await call("web_coverage", { investigationId: inv, nodeId: "client:1" }, { f: fakeFetch(SEARCH) });
    const log = await readLog(db, `guest:${OWNER}`, inv);
    expect(log!.segments.flatMap((s) => s.web ?? [])).toEqual([]);
  });
});
