// The tap's panel (decision 020): written from the records the app already holds, with the hunts run in code and one model call.
import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { leadHunts } from "@/lib/db/schema";
import { leadIdsFor } from "@/lib/agent/lead-tools";
import { panelSession, type PanelChat } from "@/lib/ask/panel-session";
import { MODEL_FOR } from "@/lib/ask/models";
import type { SessionFn, SessionRequest } from "@/lib/ask/session";
import { COST_CENTS } from "@/lib/limits/config";
import { nodeRecords } from "@/lib/map/tap-context";
import { promptFor } from "@/lib/openui/prompts";
import { putRecords } from "@/lib/records/cache";
import type { StreamEvent } from "@/lib/stream/events";
import { chunked } from "../map/helpers";
import { events, fakeSession, mapWith, post, seedCache, spentRow } from "./ask-helpers";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await seedCache(db);
}, 240_000);

let n = 0;
const guest = () => `5b1d2c63-9e2f-4a5c-8b68-1e7d3c9f${String(++n).padStart(4, "0")}`;

const NODE = "registrant:18422"; // 4 cached filings whose hunts raise leads
const PANEL = 'panel = Panel("A firm", [t])\nt = TextBlock("A record-based sentence.")';
const LEAD = (id: string) => `panel = Panel("P", [lead])\nlead = LeadCard("${id}", "Mine", "Pattern", [], "open", [])`;

type Calls = Parameters<PanelChat>[0][];
const fakeChat = (text: string, calls: Calls = []): PanelChat => (req) => {
  calls.push(req);
  return chunked(text, 40);
};
const panelText = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" && e.target === "panel" ? [e.text] : [])).join("\n");
const uuidsOf = async (node: string) => (await nodeRecords(db, node)).records.map((r) => r.nativeId);
const askPanel = async (g: string, node: string, panel: SessionFn, o: { sources?: never } = {}) =>
  post(db, fakeSession(""), { kind: "panel", person: "reporter", investigationId: await mapWith(db, [node], g), nodeId: node }, { cookie: g, panelSession: panel, ...o });

describe("panelSession", { timeout: 60_000 }, () => {
  it("yields the reply, calls onHunts once with exactly the sent filings, and sends no tools", async () => {
    const records = await nodeRecords(db, NODE);
    const heard: [string, readonly string[] | null][] = [];
    const calls: Calls = [];
    const signal = new AbortController().signal;
    const req: SessionRequest = { kind: "panel", person: "reporter", nodeId: NODE, existingNodeIds: [NODE], signal, onHunts: (id, u) => heard.push([id, u]), records };
    let out = "";
    for await (const c of panelSession(db, fakeChat(PANEL, calls))(req)) out += c;
    // The app's figure statements first (decision 021), then the model's reply as it came.
    expect(out.startsWith("fig_filings = StatTile(4,")).toBe(true);
    expect(out.endsWith(PANEL)).toBe(true);
    expect(heard).toEqual([[expect.any(String), records.records.map((r) => r.nativeId)]]);
    expect(records.records.length).toBe(4);
    expect(calls).toHaveLength(1);
    const call = calls[0] as Calls[number];
    expect(Object.keys(call).sort()).toEqual(["messages", "model", "onUsage", "signal"]); // no tool definitions go to the gateway; onUsage: its cost (I1)
    expect(call.model).toBe(MODEL_FOR.panel);
    expect(call.signal).toBe(signal);
    expect(call.messages[0]).toEqual({ role: "system", content: promptFor("panel", "reporter") });
    const user = call.messages.slice(1).map((m) => m.content).join("\n");
    for (const r of records.records) expect(user).toContain(r.ref);
    for (const id of await leadIdsFor(db, records.records.map((r) => r.nativeId))) expect(user).toContain(id);
    expect(user).toContain(NODE);
    expect(user).not.toMatch(/\btools?\b|run_hunts|search_lobbying|fetch the records/i);
  });

  it("Everyone: the code-written summary streams first, and the model gets the plain-English prompt (Task 31)", async () => {
    const records = await nodeRecords(db, NODE);
    const calls: Calls = [];
    const req: SessionRequest = { kind: "panel", person: "everyone", nodeId: NODE, existingNodeIds: [NODE], signal: new AbortController().signal, onHunts: () => undefined, records };
    let out = "";
    for await (const c of panelSession(db, fakeChat(PANEL, calls))(req)) out += c;
    expect(out).toMatch(/^summary = TextBlock\("[^"]+ reported /);
    expect(calls[0]?.messages[0]).toEqual({ role: "system", content: promptFor("panel", "everyone") });
  });

  it("Everyone on a bill: the bill line comes from the cached Congress.gov record; none when it is not cached", async () => {
    const records = await nodeRecords(db, NODE);
    const bill = { congress: 119, type: "S", number: "1367", title: "NO FAKES Act of 2025", sponsors: [], cosponsors: [], committees: [], actions: [], latestAction: { actionDate: "2025-04-09", text: "Read twice and referred to the Committee on the Judiciary." } };
    await putRecords(db, [{ ref: "congress:119-s-1367" as never, source: "congress", nativeId: "119-s-1367", url: "https://www.congress.gov/bill/119th-congress/senate-bill/1367", fetchedAt: "2026-12-14T00:00:00.000Z", payload: bill }]);
    const run = async (nodeId: string) => {
      let out = "";
      const req: SessionRequest = { kind: "panel", person: "everyone", nodeId, existingNodeIds: [nodeId], signal: new AbortController().signal, onHunts: () => undefined, records };
      for await (const c of panelSession(db, fakeChat(PANEL))(req)) out += c;
      return out;
    };
    expect(await run("bill:s1367-119")).toContain('bill_line = TextBlock("S. 1367 is a bill in the 119th Congress titled \\"NO FAKES Act of 2025\\". A proposed law. Not passed yet.")');
    expect(await run("bill:s9999-119")).not.toContain("bill_line =");
  });

  it("a bill's panel opens with the bill card for every person, from the loader; other nodes get none", async () => {
    const records = await nodeRecords(db, NODE);
    const asked: string[] = [];
    const loader = async (id: string) => (asked.push(id), id.startsWith("bill:") ? ({ bill: { status: "could_not_check" }, lobbying: { status: "not_counted", reason: "could_not_check" } } as const) : null);
    const run = async (person: "everyone" | "reporter" | "broadcast", nodeId: string) => {
      let out = "";
      const calls: Calls = [];
      const req: SessionRequest = { kind: "panel", person, nodeId, existingNodeIds: [nodeId], signal: new AbortController().signal, onHunts: () => undefined, records };
      for await (const c of panelSession(db, fakeChat(PANEL, calls), loader)(req)) out += c;
      return { out, user: calls[0]?.messages.at(-1)?.content ?? "" };
    };
    for (const person of ["everyone", "reporter", "broadcast"] as const) {
      const { out, user } = await run(person, "bill:s2455-119");
      expect(out.startsWith('bill_card = BillTimeline({label: "S. 2455", congress: 119, url: "https://www.congress.gov/bill/119th-congress/senate-bill/2455"}, "could_not_check"')).toBe(true);
      expect(out).not.toContain("bill_line =");
      expect(user).toContain("bill_card");
    }
    expect((await run("reporter", NODE)).out).not.toContain("BillTimeline");
    expect(asked.filter((id) => !id.startsWith("bill:"))).toEqual([NODE]);
  });

  it("the bill card carries a member card per sponsor and co-sponsor on screen, but the model is shown none of them", async () => {
    const records = await nodeRecords(db, NODE);
    const bill = { congress: 119, type: "S", number: "1367", title: "NO FAKES Act of 2025", introducedDate: "2025-04-09", sponsors: [{ bioguideId: "C001088", fullName: "Sen. Coons, Christopher A. [D-DE]", party: "D", state: "DE", lastName: "Coons" }], cosponsors: [], committees: [], actions: [], latestAction: null, summaries: [] };
    const loader = async () => ({ bill: { status: "ok", bill, fetchedAt: "2026-12-17T00:00:00.000Z" }, lobbying: { status: "not_counted", reason: "late" } }) as never;
    const calls: Calls = [];
    let out = "";
    const req: SessionRequest = { kind: "panel", person: "reporter", nodeId: "bill:s1367-119", existingNodeIds: [], signal: new AbortController().signal, onHunts: () => undefined, records };
    for await (const c of panelSession(db, fakeChat(PANEL, calls), loader)(req)) out += c;
    expect(out).toContain('[MemberProfile("C001088", "Sen. Christopher A. Coons", "Coons", "D", "DE"');
    expect(out).toContain('website: "https://www.coons.senate.gov"');
    const user = calls[0]?.messages.at(-1)?.content ?? "";
    expect(user).toContain("bill_card = BillTimeline(");
    expect(user).not.toContain("MemberProfile");
  });

  it("a loader that throws leaves the bill card out and the panel is still written", async () => {
    const records = await nodeRecords(db, NODE);
    let out = "";
    const req: SessionRequest = { kind: "panel", person: "reporter", nodeId: "bill:s2455-119", existingNodeIds: [], signal: new AbortController().signal, onHunts: () => undefined, records };
    for await (const c of panelSession(db, fakeChat(PANEL), async () => { throw new Error("boom"); })(req)) out += c;
    expect(out).not.toContain("BillTimeline");
    expect(out.endsWith(PANEL)).toBe(true);
  });

  it("refuses to run without records, so it never answers from nothing", async () => {
    const req: SessionRequest = { kind: "panel", person: "reporter", nodeId: NODE, existingNodeIds: [NODE], signal: new AbortController().signal, onHunts: () => undefined };
    const calls: Calls = [];
    await expect((async () => { for await (const _ of panelSession(db, fakeChat(PANEL, calls))(req)) void _; })()).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });

  it("hunts that fail supply no leads, as a failed run_hunts call does, and the panel is still written", async () => {
    const uuid = "22222222-2222-4222-8222-222222222222";
    const broken = { ref: `lda:${uuid}` as never, source: "lda" as const, nativeId: uuid, url: "https://lda.gov/x", fetchedAt: "2026-12-14T00:00:00.000Z", payload: { filing_uuid: uuid } };
    await putRecords(db, [broken]); // a filing the hunts cannot read: flatten throws
    const heard: unknown[] = [];
    const calls: Calls = [];
    const seen: unknown[] = [];
    const req: SessionRequest = { kind: "panel", person: "reporter", nodeId: NODE, existingNodeIds: [NODE], signal: new AbortController().signal, onHunts: (id, u) => heard.push([id, u]), onActivity: (a) => seen.push(a), records: { status: "ok", source: "lda", records: [broken], text: "Records: one" } };
    let out = "";
    for await (const c of panelSession(db, fakeChat(PANEL, calls))(req)) out += c;
    expect(out).toBe(PANEL); // the figures could not be counted from this filing either: none are written, never wrong ones
    expect(heard).toEqual([]);
    expect(calls[0]?.messages.at(-1)?.content).toMatch(/hunts could not run/i);
    // Rules review I7: the failure is the app's to say, as a could-not-check row, not left to the model's wording.
    expect(seen).toContainEqual(expect.objectContaining({ step: "hunts", state: "could_not_check", cause: "failed" }));
  });
});

describe("POST /api/ask kind panel", { timeout: 60_000 }, () => { // each panel runs the hunts and their checks: slow under load
  it("uses the panel session; a first answer still uses the agent's session", async () => {
    const used: string[] = [];
    const tag = (name: string, text: string): SessionFn => async function* (req) {
      used.push(`${name}:${req.kind}`);
      yield* fakeSession(text)(req);
    };
    const g = guest();
    await events(await post(db, tag("eve", ""), { kind: "panel", person: "reporter", investigationId: await mapWith(db, [NODE], g), nodeId: NODE }, { cookie: g, panelSession: tag("local", PANEL) }));
    await events(await post(db, tag("eve", 'root = Stack([map, panel])\nmap = MapCanvas([], [])\n' + PANEL), { kind: "first_answer", person: "reporter", question: "q" }, { cookie: g, panelSession: tag("local", PANEL) }));
    expect(used).toEqual(["local:panel", "eve:first_answer"]);
  });

  it("hands the session the node's records, and charges one panel", async () => {
    const g = guest();
    const calls: Calls = [];
    const es = await events(await askPanel(g, NODE, panelSession(db, fakeChat(PANEL, calls))));
    expect(panelText(es)).toContain("A record-based sentence.");
    expect(calls).toHaveLength(1);
    for (const u of await uuidsOf(NODE)) expect(calls[0]?.messages.map((m) => m.content).join("")).toContain(`lda:${u}`);
    expect(await spentRow(db, `guest:${g}`)).toMatchObject({ replies: 1, cents: COST_CENTS.panel });
  });

  // Rules review I5: a panel answer's prose never states a count the model wrote, as a first answer's does not; the server's own
  // summary statement keeps its numbers.
  it("a panel answer's TextBlock loses the sentence with the model's count; the server's statements keep theirs", async () => {
    const reply = 'panel = Panel("A firm", [t])\nt = TextBlock("The firm filed 12 reports worth $90,000. It lobbied on S. 1367 in 2026.")';
    const es = await events(await askPanel(guest(), NODE, panelSession(db, fakeChat(reply))));
    const text = panelText(es);
    expect(text).toContain("It lobbied on S. 1367 in 2026.");
    expect(text).not.toContain("12 reports");
    expect(text).not.toContain("$90,000");
  });

  it("sends the node's fact rows once, as panel_rows, so the dials can count again in the browser (Task 23)", async () => {
    const es = await events(await askPanel(guest(), NODE, panelSession(db, fakeChat(PANEL))));
    const rows = es.filter((e) => e.type === "panel_rows");
    expect(rows).toHaveLength(1);
    const r = rows[0] as Extract<StreamEvent, { type: "panel_rows" }>;
    expect(r.nodeId).toBe(NODE);
    expect(r.plain).toBe(false);
    expect(r.cut).toBeNull();
    expect(r.rows.map((x) => x.ref).sort()).toEqual((await uuidsOf(NODE)).map((u) => `lda:${u}`).sort());
    expect(es.findIndex((e) => e.type === "panel_rows")).toBeLessThan(es.findIndex((e) => e.type === "done"));
  });

  it("a node with no filings: one no_records event, then done; no model call, no charge", async () => {
    const g = guest();
    const calls: Calls = [];
    const none = { searchFilings: async () => ({ status: "none", fetchedAt: "2026-12-14T00:00:00.000Z" }) } as never;
    const es = await events(await askPanel(g, "client:5550007", panelSession(db, fakeChat(PANEL, calls)), { sources: none }));
    expect(es).toEqual([{ type: "no_records", source: "lda" }, expect.objectContaining({ type: "done" })]);
    expect(calls).toHaveLength(0);
    expect(await spentRow(db, `guest:${g}`)).toBeUndefined();
  });

  it("a source that is down: one could_not_check event, then done; no model call, no charge", async () => {
    const g = guest();
    const calls: Calls = [];
    const down = { searchFilings: async () => ({ status: "could_not_check", source: "lda", reason: "rate limited", retryAfterSec: 30 }) } as never;
    const es = await events(await askPanel(g, "client:5550008", panelSession(db, fakeChat(PANEL, calls)), { sources: down }));
    expect(es).toEqual([{ type: "could_not_check", source: "lda", retryAfterSec: 30 }, expect.objectContaining({ type: "done" })]);
    expect(calls).toHaveLength(0);
    expect(await spentRow(db, `guest:${g}`)).toBeUndefined();
  });

  it("a node with no verified lookup is could_not_check, not 'no records', and costs nothing", async () => {
    const g = guest();
    const calls: Calls = [];
    const es = await events(await askPanel(g, "lobbyist:999999993", panelSession(db, fakeChat(PANEL, calls))));
    expect(es.map((e) => e.type)).toEqual(["could_not_check", "done"]);
    expect(calls).toHaveLength(0);
    expect(await spentRow(db, `guest:${g}`)).toBeUndefined();
  });

  it("the node must be on the saved map: 400, and nothing is charged", async () => {
    const g = guest();
    const res = await post(db, fakeSession(""), { kind: "panel", person: "reporter", investigationId: await mapWith(db, ["client:70592"], g), nodeId: NODE }, { cookie: g, panelSession: panelSession(db, fakeChat(PANEL)) });
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "That box is not saved on this map yet. Try again once the map finishes drawing." });
    expect(text).not.toContain("18422"); // the node is not echoed
    expect(await spentRow(db, `guest:${g}`)).toBeUndefined();
  });

  it("a LeadCard for a lead the in-process hunts raised is replaced by the server's; an id they did not raise is dropped", async () => {
    const [raised] = [...(await leadIdsFor(db, await uuidsOf(NODE)))];
    if (!raised) throw new Error("no lead raised");
    const shown = await events(await askPanel(guest(), NODE, panelSession(db, fakeChat(LEAD(raised)))));
    expect(panelText(shown)).toContain(raised);
    expect(panelText(shown)).not.toContain('"Mine"');
    expect(shown.some((e) => e.type === "statement_dropped" && e.reason === "unknown_lead")).toBe(false);
    const other = await events(await askPanel(guest(), NODE, panelSession(db, fakeChat(LEAD("11111111-1111-4111-8111-111111111111")))));
    expect(other).toContainEqual({ type: "statement_dropped", name: "lead", reason: "unknown_lead", component: "LeadCard" });
  });

  it("writes lead_hunts rows for the in-process hunt, as for an agent's run_hunts call", async () => {
    const res = await askPanel(guest(), NODE, panelSession(db, fakeChat(PANEL)));
    await events(res);
    const inv = res.headers.get("x-investigation-id") as string;
    const uuids = await uuidsOf(NODE);
    const rows = await db.select().from(leadHunts).where(eq(leadHunts.investigationId, inv));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.map((r) => r.leadId).sort()).toEqual([...(await leadIdsFor(db, uuids))].sort());
    for (const r of rows) expect(r.filingUuids).toEqual(uuids);
  });

  it("the figures on screen are the app's: a model StatTile is dropped and a rewritten figure is replaced (decision 021)", async () => {
    const reply = [
      'root = Panel("A firm", [sec_figures, mine], "Lobbying firm")',
      'fig_filings = StatTile(999, "filings", "Filings in these records", null, ["lda:5e482f9b-018d-4823-a4c8-9ca11c77bf4e"])',
      'mine = StatTile(123456, "USD", "Made up", "lda:5e482f9b-018d-4823-a4c8-9ca11c77bf4e")',
    ].join("\n");
    const es = await events(await askPanel(guest(), NODE, panelSession(db, fakeChat(reply))));
    const panel = panelText(es);
    expect(panel).not.toContain("999");
    expect(panel).not.toContain("123456");
    expect(panel.match(/fig_filings = StatTile\(4, "filings"/g)?.length).toBe(2); // the app's, then the app's again in place of the model's
    expect(es).toContainEqual({ type: "statement_dropped", name: "mine", reason: "model_wrote_figure", component: "StatTile" });
    // The figures stream before anything the model wrote.
    const first = es.find((e) => e.type === "statements");
    expect(first).toMatchObject({ target: "panel", text: expect.stringMatching(/^fig_filings = StatTile\(4,/) });
  });

  it("leaving the stream aborts the signal handed to the gateway call", async () => {
    let signal: AbortSignal | undefined;
    const slow: PanelChat = (req) => (async function* () {
      signal = req.signal;
      for (let i = 0; i < 100; i++) {
        yield "// note\n";
        await new Promise((r) => setTimeout(r, 5));
      }
    })();
    const res = await askPanel(guest(), NODE, panelSession(db, slow));
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    while (signal === undefined) await reader.read(); // the figures arrive before the model call starts
    await reader.read();
    await reader.cancel();
    expect(signal?.aborted).toBe(true);
  });
});
