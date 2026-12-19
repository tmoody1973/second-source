import { beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { investigationNodes, nodes, spendDaily } from "@/lib/db/schema";
import { handleTap, type TapDeps } from "@/lib/tap/handler";
import { createInvestigation, persistMap } from "@/lib/ask/persist";
import { easternDay } from "@/lib/limits/spend";
import { GatewayCutOffError, type ChatMessage } from "@/lib/model/gateway";
import { ModelPaused } from "@/lib/model/paused";
import { decodeEvents, type StreamEvent } from "@/lib/stream/events";
import { chunked, GEMINI_TAP, nodeIdsOf, REPORTER, reply, SYNTHETIC_TAP_8 } from "../map/helpers";
import { jar, seedCache } from "./ask-helpers";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await seedCache(db);
}, 240_000);

// Each test is a different guest, so spend rows never collide.
let n = 0;
const guest = () => `3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e${String(++n).padStart(4, "0")}`;

type Chat = TapDeps["chat"];
type Calls = { messages: readonly ChatMessage[]; signal: AbortSignal }[];
const fakeChat = (text: string, calls: Calls = []): Chat => (req) => {
  calls.push(req);
  return chunked(text, 40);
};

/** An investigation owned by `g` whose saved map holds the first answer's 12 nodes (plus registrant:314237). */
async function seeded(g: string, extra: readonly string[] = ["registrant:314237"]): Promise<string> {
  const id = await createInvestigation(db, `guest:${g}`, { title: "t", startQuestion: "q", personSetting: "reporter" });
  const ids = [...new Set([...nodeIdsOf(reply(REPORTER)), ...extra])];
  const kind = (i: string) => (i.startsWith("registrant:") ? "lobbying_firm" : i.startsWith("lobbyist:") ? "lobbyist" : "organization");
  await persistMap(db, id, ids.map((i) => ({ id: i, kind: kind(i) as "organization", label: `Saved name ${i}`, tier: "tentative" as const })), []);
  return id;
}

const post = (g: string, body: unknown, chat: Chat, signal?: AbortSignal): Promise<Response> =>
  handleTap(new Request("http://localhost/api/tap", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" }, ...(signal ? { signal } : {}) }), { db, cookies: jar(g), chat });

async function events(res: Response): Promise<StreamEvent[]> {
  const out: StreamEvent[] = [];
  let carry = "";
  const reader = (res.body as ReadableStream<Uint8Array>).getReader();
  const dec = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    const d = decodeEvents(dec.decode(value, { stream: !done }), carry);
    out.push(...d.events);
    carry = d.carry;
    if (done) return out;
  }
}
const mapText = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" ? [e.text] : []));
const body = (investigationId: string, nodeId = "registrant:314237") => ({ person: "reporter", investigationId, nodeId });
const spent = async (g: string) => (await db.select().from(spendDaily).where(and(eq(spendDaily.day, easternDay()), eq(spendDaily.who, `guest:${g}`))))[0];

describe("POST /api/tap: the Gemini tap", () => {
  it("every statements event has target map; none re-adds a node on the map; at most 6 new nodes", async () => {
    const g = guest();
    const id = await seeded(g);
    const es = await events(await post(g, body(id), fakeChat(reply(GEMINI_TAP))));
    const statements = es.filter((e) => e.type === "statements");
    expect(statements.length).toBeGreaterThan(0);
    expect(statements.every((e) => e.target === "map")).toBe(true);
    const onMap = new Set([...nodeIdsOf(reply(REPORTER)), "registrant:314237"]);
    const added = mapText(es).flatMap((t) => [...t.matchAll(/MapNode\("([^"]+)"/g)].map((m) => m[1] as string));
    expect(added.filter((a) => onMap.has(a))).toEqual([]);
    expect(new Set(added).size).toBeLessThanOrEqual(6);
    expect(added).toHaveLength(6);
    expect(es.filter((e) => e.type === "link_dropped")).toEqual([]);
    expect(es.at(-1)).toMatchObject({ type: "done" });
  });

  it("saves the branch it sent, for a reload or a shared link (shares wave)", async () => {
    const g = guest();
    const id = await seeded(g);
    const es = await events(await post(g, body(id), fakeChat(reply(GEMINI_TAP))));
    const { readLog } = await import("@/lib/share/log");
    const log = await readLog(db, `guest:${g}`, id);
    expect(log?.segments).toHaveLength(1);
    expect(log?.segments[0]).toMatchObject({ kind: "tap", nodeId: "registrant:314237", person: "reporter" });
    expect(log?.segments[0]?.events).toEqual(es.filter((e) => e.type !== "done"));
  });

  it("done carries first-statements and total timings", async () => {
    const g = guest();
    const es = await events(await post(g, body(await seeded(g)), fakeChat(reply(GEMINI_TAP))));
    const done = es.at(-1);
    if (done?.type !== "done" || !done.timings) throw new Error("no timings");
    expect(done.timings.firstStatementsMs).toBeGreaterThanOrEqual(0);
  });

  it("the cap of 6 holds through the route (the synthetic 8-node tap)", async () => {
    const g = guest();
    const es = await events(await post(g, body(await seeded(g)), fakeChat(reply(SYNTHETIC_TAP_8))));
    const added = mapText(es).flatMap((t) => [...t.matchAll(/MapNode\("([^"]+)"/g)].map((m) => m[1] as string));
    expect(new Set(added).size).toBe(6);
    expect(es.filter((e) => e.type === "node_capped")).toHaveLength(2);
  });

  it("sends the model the system prompt, the saved map and the node's records, and charges one tap", async () => {
    const g = guest();
    const calls: Calls = [];
    await events(await post(g, body(await seeded(g)), fakeChat(reply(GEMINI_TAP), calls)));
    const m = calls[0]?.messages ?? [];
    expect(m.map((x) => x.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(m[1]?.content).toContain("lda:2280fc65-a4cc-4736-9acb-dc61c127742a");
    expect(m[2]?.content).toContain('tn_registrant_314237 = MapNode("registrant:314237"');
    expect(await spent(g)).toMatchObject({ replies: 1, cents: 1 });
  });

  // Job D: a tap the gateway refused (stubbed) never reached the person, so it counts no reply and costs nothing.
  it("a refused tap is refunded; one that failed after its first word still charges", async () => {
    const g = guest();
    const refused: Chat = async function* () {
      throw new ModelPaused();
    };
    expect((await events(await post(g, body(await seeded(g)), refused))).some((e) => e.type === "model_paused")).toBe(true);
    expect(await spent(g)).toMatchObject({ replies: 0, cents: 0 });
    const midway: Chat = async function* () {
      yield reply(GEMINI_TAP).slice(0, 80);
      throw new ModelPaused();
    };
    await events(await post(g, body(await seeded(g)), midway));
    expect(await spent(g)).toMatchObject({ replies: 1, cents: 1 });
  });
});

describe("POST /api/tap: the server's map, not the browser's", () => {
  it("a map in the body decides nothing: a node the browser claims but the server has not saved is not on the map", async () => {
    const g = guest();
    const id = await seeded(g);
    const lie = { ...body(id), map: 'n = MapNode("lobbyist:143330", "lobbyist", "PAUL NEMETZ", null, "tentative")\nmap = MapCanvas([n], [])' };
    const es = await events(await post(g, lie, fakeChat(reply(GEMINI_TAP))));
    // lobbyist:143330 is new to the server's map, so it is added (and counted), not skipped as "existing"
    expect(mapText(es).some((t) => t.includes('MapNode("lobbyist:143330"'))).toBe(true);
  });

  it("the tapped node must be on the saved map: 400, and nothing is charged", async () => {
    const g = guest();
    const id = await seeded(g);
    const res = await post(g, { ...body(id, "client:123456789"), map: 'n = MapNode("client:123456789", "organization", "x", null, "tentative")' }, fakeChat(""));
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "That box is not saved on this map yet. Try again once the map finishes drawing." });
    expect(text).not.toContain("123456789"); // the node is not echoed
    expect(await spent(g)).toBeUndefined();
  });

  it("another guest's investigation is 404 and nothing is charged", async () => {
    const owner = guest();
    const other = guest();
    const id = await seeded(owner);
    const res = await post(other, body(id), fakeChat(""));
    expect(res.status).toBe(404);
    expect(await spent(other)).toBeUndefined();
  });

  it.each([
    ["not json", "{nope"],
    ["unknown person", { person: "pirate", investigationId: "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a11", nodeId: "client:1" }],
    ["investigation id not a uuid", { person: "reporter", investigationId: "abc", nodeId: "client:1" }],
    ["untyped node id", { person: "reporter", investigationId: "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a11", nodeId: "70592" }],
    ["node id over 200 characters", { person: "reporter", investigationId: "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a11", nodeId: `client:${"1".repeat(200)}` }],
  ])("%s is a 400 that does not echo the input and charges nothing", async (_n, b) => {
    const g = guest();
    const res = await handleTap(new Request("http://localhost/api/tap", { method: "POST", body: typeof b === "string" ? b : JSON.stringify(b) }), { db, cookies: jar(g), chat: fakeChat("") });
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain("pirate");
    expect(await spent(g)).toBeUndefined();
  });
});

describe("POST /api/tap: map only", () => {
  const PANELISH = 'panel = Panel("P", [t])\nt = TextBlock("A sentence.")\n';

  it("a panel-shaped statement is dropped and never emitted", async () => {
    const g = guest();
    const es = await events(await post(g, body(await seeded(g)), fakeChat(PANELISH + reply(GEMINI_TAP))));
    expect(es.some((e) => e.type === "statements" && e.target === "panel")).toBe(false);
    expect(mapText(es).join("")).not.toContain("Panel(");
    expect(es.some((e) => e.type === "statement_dropped" && e.name === "panel" && e.reason === "panel_on_tap")).toBe(true);
  });
});

describe("POST /api/tap: could not check, and no records (before any charge)", () => {
  const down = (retryAfterSec?: number) => ({ searchFilings: async () => ({ status: "could_not_check", source: "lda", reason: "rate limited", ...(retryAfterSec ? { retryAfterSec } : {}) }) }) as never;
  const post2 = (g: string, b: unknown, chat: Chat, sources: unknown) =>
    handleTap(new Request("http://localhost/api/tap", { method: "POST", body: JSON.stringify(b) }), { db, cookies: jar(g), chat, sources: sources as never });

  it("a source that is down: one could_not_check event, then done; no model call, no spend row", async () => {
    const g = guest();
    const id = await seeded(g, ["registrant:314237", "client:5550003"]);
    const calls: Calls = [];
    const es = await events(await post2(g, body(id, "client:5550003"), fakeChat(reply(GEMINI_TAP), calls), down(30)));
    expect(es).toEqual([{ type: "could_not_check", source: "lda", retryAfterSec: 30 }, expect.objectContaining({ type: "done" })]);
    expect(calls).toHaveLength(0);
    expect(await spent(g)).toBeUndefined();
  });

  it("a lobbyist with no cached filings cannot be looked up: could_not_check, not 'no records'", async () => {
    const g = guest();
    const id = await seeded(g, ["lobbyist:999999992"]);
    const es = await events(await handleTap(new Request("http://localhost/api/tap", { method: "POST", body: JSON.stringify(body(id, "lobbyist:999999992")) }), { db, cookies: jar(g), chat: fakeChat("") }));
    expect(es.map((e) => e.type)).toEqual(["could_not_check", "done"]);
    expect(await spent(g)).toBeUndefined();
  });

  it("a source that answered with nothing: one no_records event naming the source, then done; no model call, no spend row", async () => {
    const g = guest();
    const id = await seeded(g, ["registrant:314237", "client:5550005"]);
    const calls: Calls = [];
    const none = { searchFilings: async () => ({ status: "none", fetchedAt: "2026-12-14T00:00:00.000Z" }) };
    const es = await events(await post2(g, body(id, "client:5550005"), fakeChat(reply(GEMINI_TAP), calls), none));
    expect(es).toEqual([{ type: "no_records", source: "lda" }, expect.objectContaining({ type: "done" })]);
    expect(calls).toHaveLength(0);
    expect(await spent(g)).toBeUndefined();
  });
});

describe("POST /api/tap: lines never reuse a map name", () => {
  const names = (t: string) => [...t.matchAll(/^(\w+) = Map(?:Node|Link)\(/gm)].map((m) => m[1] as string);

  it("no emitted statement name equals a first-answer name, and every link's ends resolve", async () => {
    const g = guest();
    const es = await events(await post(g, body(await seeded(g)), fakeChat(reply(GEMINI_TAP))));
    const first = new Set(names(reply(REPORTER)));
    const out = mapText(es).flatMap((t) => names(t));
    expect(out.length).toBeGreaterThan(0);
    expect(out.filter((n) => first.has(n))).toEqual([]);
    expect(out.every((n) => /^t[nl]_\w+$/.test(n))).toBe(true);
    expect(new Set(out).size).toBe(out.length);
    const have = new Set([...nodeIdsOf(reply(REPORTER)), ...mapText(es).flatMap((t) => [...t.matchAll(/MapNode\("([^"]+)"/g)].map((m) => m[1] as string))]);
    for (const t of mapText(es)) for (const m of t.matchAll(/MapLink\("([^"]+)", "([^"]+)"/g)) { expect(have.has(m[1] as string)).toBe(true); expect(have.has(m[2] as string)).toBe(true); }
  });
});

describe("POST /api/tap: failures", () => {
  it("a cut-off reply sends reply_cut_off then done, keeping what was already checked", async () => {
    const g = guest();
    const text = reply(GEMINI_TAP);
    const chat: Chat = async function* () {
      yield text.slice(0, text.indexOf("l_inv_fery = "));
      throw new GatewayCutOffError("length");
    };
    const es = await events(await post(g, body(await seeded(g)), chat));
    expect(es).toContainEqual({ type: "reply_cut_off", reason: "length" });
    expect(es.some((e) => e.type === "statements")).toBe(true);
    expect(es.at(-1)?.type).toBe("done");
  });

  it("any other failure is one error event, logged by class only", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const g = guest();
    const chat: Chat = async function* () {
      yield "n = ";
      throw new TypeError("secret detail in /Users/x");
    };
    const es = await events(await post(g, body(await seeded(g)), chat));
    expect(es.filter((e) => e.type === "error")).toHaveLength(1);
    expect(JSON.stringify(es)).not.toContain("secret detail");
    expect(JSON.stringify(spy.mock.calls)).toContain("TypeError");
    expect(JSON.stringify(spy.mock.calls)).not.toContain("secret detail");
    expect(es.at(-1)?.type).toBe("done");
    spy.mockRestore();
  });

  it("leaving the stream aborts the signal handed to the model", async () => {
    const g = guest();
    let signal: AbortSignal | undefined;
    const chat: Chat = async function* (req) {
      signal = req.signal;
      for (let i = 0; i < 100; i++) {
        yield "// note\n";
        await new Promise((r) => setTimeout(r, 5));
      }
    };
    const res = await post(g, body(await seeded(g)), chat);
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    await reader.read();
    await reader.cancel();
    expect(signal?.aborted).toBe(true);
  });

  it("a refused charge sends one limit event, then done, and never calls the model", async () => {
    const g = guest();
    const id = await seeded(g);
    await db.insert(spendDaily).values({ day: easternDay(), who: `guest:${g}`, cents: 0, replies: 30 });
    const calls: Calls = [];
    const es = await events(await post(g, body(id), fakeChat(reply(GEMINI_TAP), calls)));
    expect(es.map((e) => e.type)).toEqual(["limit", "done"]);
    expect(calls).toHaveLength(0);
  });
});

describe("POST /api/tap: what is saved", () => {
  it("saves the checked new nodes, and never overwrites a saved name", async () => {
    const g = guest();
    const id = await seeded(g);
    // a model-written label for a node that already has a saved name must not rename it
    const rename = reply(GEMINI_TAP).replace("PAUL NEMETZ", "RENAMED BY MODEL");
    await events(await post(g, body(id), fakeChat(rename)));
    const rows = await db.select().from(investigationNodes).where(eq(investigationNodes.investigationId, id));
    expect(rows.map((r) => r.nodeId)).toEqual(expect.arrayContaining(["lobbyist:143330", "lobbyist:139073"]));
    expect(rows).toHaveLength(nodeIdsOf(reply(REPORTER)).length + 6);
    // earlier taps in this file saved the node as PAUL NEMETZ; a later label never renames it
    const [row] = await db.select().from(nodes).where(eq(nodes.id, "lobbyist:143330"));
    expect(row?.name).toBe("PAUL NEMETZ");
  });

  it("does not save a node the check refused", async () => {
    const g = guest();
    const id = await seeded(g);
    const text = 'a = MapNode("client:1", "lead", "Sneaky", null, "tentative")\nmap = MapCanvas([a], [])';
    await events(await post(g, body(id), fakeChat(text)));
    const rows = await db.select().from(investigationNodes).where(eq(investigationNodes.investigationId, id));
    expect(rows.map((r) => r.nodeId)).not.toContain("client:1");
  });
});
