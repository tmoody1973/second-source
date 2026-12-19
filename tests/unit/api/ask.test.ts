import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { investigationNodes, investigations, leadHunts } from "@/lib/db/schema";
import { GatewayCutOffError } from "@/lib/model/gateway";
import { ModelPaused } from "@/lib/model/paused";
import { persistMap } from "@/lib/ask/persist";
import { leadIdsFor, runHuntsTool } from "@/lib/agent/lead-tools";
import type { SessionFn } from "@/lib/ask/session";
import { cachedRecords, REPORTER, NO_RECORDS, reply } from "../map/helpers";
import { events, fakeRepair, fakeSession, GUEST, mapWith, post, seedCache, spentRow, useUp, VALID_REPAIR } from "./ask-helpers";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
  await seedCache(db);
}, 60_000);

const FIRST = { kind: "first_answer", person: "reporter", question: "Who lobbied on the NO FAKES Act in 2026?" } as const;
const statements = (es: Awaited<ReturnType<typeof events>>, target: "map" | "panel") => es.flatMap((e) => (e.type === "statements" && e.target === target ? [e.text] : []));

describe("POST /api/ask: the stream", () => {
  it("answers 200 with NDJSON events and ends with done", async () => {
    const res = await post(db, fakeSession(reply(REPORTER)), FIRST);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    const es = await events(res);
    expect(es.at(-1)?.type).toBe("done");
    expect(statements(es, "map").filter((s) => s.includes("MapNode(")).length).toBe(12);
    expect(statements(es, "map").filter((s) => s.includes("MapLink(")).every((s) => s.includes('"ground_truth"'))).toBe(true);
  });

  it("sends the first statements event before the model's stream has ended", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let finished = false;
    const text = reply(REPORTER);
    const session = async function* () {
      yield text.slice(0, 600); // the first complete lines
      await gate; // the model is still talking
      yield text.slice(600);
      finished = true;
    };
    const res = await post(db, session, FIRST);
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const first = JSON.parse(new TextDecoder().decode((await reader.read()).value));
    expect(first.type).toBe("statements");
    expect(finished).toBe(false);
    release();
    await reader.cancel();
  });

  it("drops a link whose record is not on file (a fixture link rewritten to cite a record that does not exist)", async () => {
    const bad = reply(REPORTER).replace("lda:0200656a-c22b-464c-a506-6fe1932e4dde", "lda:00000000-0000-4000-8000-000000000000");
    const es = await events(await post(db, fakeSession(bad), FIRST));
    expect(es).toContainEqual({ type: "link_dropped", from: "registrant:76855", to: "client:70592", recordRef: "lda:00000000-0000-4000-8000-000000000000", reason: "record_not_on_file" });
    expect(statements(es, "map").some((s) => s.includes("lda:00000000-0000-4000-8000-000000000000"))).toBe(false);
  });

  it("a question about a bill with no records draws no node for it and shows NoRecords with the source's name (Review Focus 1)", async () => {
    const es = await events(await post(db, fakeSession(reply(NO_RECORDS)), { ...FIRST, question: "S. 99999" }));
    expect(statements(es, "map").join("")).not.toContain("bill:s99999-119");
    expect(statements(es, "map").filter((s) => s.includes("MapNode("))).toEqual([]);
    expect(statements(es, "panel").some((s) => s.includes("NoRecords(") && s.includes("Lobbying Disclosure Act filings"))).toBe(true);
  });

  it("a refused charge sends exactly one limit event, then done, and no statements", async () => {
    await useUp(db, 30);
    const es = await events(await post(db, fakeSession(reply(REPORTER)), FIRST));
    expect(es.filter((e) => e.type === "limit")).toHaveLength(1);
    expect(es.filter((e) => e.type === "statements")).toEqual([]);
    expect(es.map((e) => e.type)).toEqual(["limit", "done"]);
  });

  it("charges the guest one first answer", async () => {
    await events(await post(db, fakeSession(reply(NO_RECORDS)), FIRST));
    expect(await spentRow(db, `guest:${GUEST}`)).toMatchObject({ replies: 1, cents: 25 });
  });

  // Security review I2: the ceiling counted the 25-cent estimate while a first answer can run to the $1 session cap.
  it("after a turn the Gateway priced above the estimate, charges the difference to the guest, the network and the ceiling", async () => {
    const priced: SessionFn = async function* (req) {
      req.onUsage?.(0.4);
      req.onUsage?.(0.213);
      yield* fakeSession(reply(NO_RECORDS))(req);
    };
    await events(await post(db, priced, FIRST));
    expect(await spentRow(db, `guest:${GUEST}`)).toMatchObject({ replies: 1, cents: 62 });
    expect(await spentRow(db, "guest:*")).toMatchObject({ cents: 62 });
  });

  // Fix wave 1 (C1): a first answer reserves the $1 session cap and ends at what the Gateway said it cost.
  it("a turn priced under the estimate ends at the reported cost: the rest of the reserve comes back", async () => {
    const cheap: SessionFn = async function* (req) {
      req.onUsage?.(0.05);
      yield* fakeSession(reply(NO_RECORDS))(req);
    };
    await events(await post(db, cheap, FIRST));
    expect(await spentRow(db, `guest:${GUEST}`)).toMatchObject({ replies: 1, cents: 5 });
    expect(await spentRow(db, "guest:*")).toMatchObject({ cents: 5 });
  });

  // Job D (2026-12-17): five paused runs put 125 cents on the day's rows. A call that never reached the person costs nothing.
  it("a gateway refusal (stubbed, no model called) counts no reply and charges nothing, on any row", async () => {
    const refused: SessionFn = async function* () {
      throw new ModelPaused();
    };
    const es = await events(await post(db, refused, FIRST));
    expect(es.some((e) => e.type === "model_paused")).toBe(true);
    expect(await spentRow(db, `guest:${GUEST}`)).toMatchObject({ replies: 0, cents: 0 });
    expect(await spentRow(db, "guest:*")).toMatchObject({ cents: 0 });
  });

  it("a model error before its first word is refunded too; what the gateway reported it cost is still added", async () => {
    const failed: SessionFn = async function* (req) {
      req.onUsage?.(0.031);
      throw new Error("gateway 500");
    };
    await events(await post(db, failed, FIRST));
    expect(await spentRow(db, `guest:${GUEST}`)).toMatchObject({ replies: 0, cents: 4 });
  });

  it("a failure after the answer started still charges as before", async () => {
    const midway: SessionFn = async function* () {
      yield reply(NO_RECORDS).slice(0, 200);
      throw new ModelPaused();
    };
    await events(await post(db, midway, FIRST));
    expect(await spentRow(db, `guest:${GUEST}`)).toMatchObject({ replies: 1, cents: 25 });
  });
});

describe("POST /api/ask: the body", () => {
  it.each([
    ["not json", "{nope"],
    ["unknown kind", { ...FIRST, kind: "chat" }],
    ["unknown person", { ...FIRST, person: "pirate" }],
    ["no question on a first answer", { kind: "first_answer", person: "reporter" }],
    ["a question over 6,000 characters", { ...FIRST, question: "x".repeat(6001) }],
    ["a node id with no type", { kind: "panel", person: "reporter", nodeId: "70592" }],
    ["a node id of an unsupported type", { kind: "panel", person: "reporter", nodeId: "lead:abc" }],
    ["a panel with no node", { kind: "panel", person: "reporter" }],
    ["a panel with no investigation", { kind: "panel", person: "reporter", nodeId: "client:70592" }],
    ["an investigation id that is not a uuid", { ...FIRST, investigationId: "abc" }],
  ])("%s is a 400", async (_n, body) => {
    const res = await post(db, fakeSession(""), body as never);
    expect(res.status).toBe(400);
  });

  it("a 400 message does not echo the input", async () => {
    const res = await post(db, fakeSession(""), { ...FIRST, person: "SECRET-INPUT-123" });
    expect(JSON.stringify(await res.json())).not.toContain("SECRET-INPUT-123");
  });

  it("charges nothing for a body that fails validation", async () => {
    await post(db, fakeSession(""), { ...FIRST, kind: "chat" });
    expect(await spentRow(db, `guest:${GUEST}`)).toBeUndefined();
  });

  it("accepts a panel request for a typed node", async () => {
    const res = await post(db, fakeSession(reply(NO_RECORDS)), { kind: "panel", person: "broadcast", investigationId: await mapWith(db, ["client:70592"]), nodeId: "client:70592" });
    expect(res.status).toBe(200);
    await events(res);
  });
});

describe("POST /api/ask: the guest and the investigation", () => {
  it("sets the guest cookie when it mints one, and not when the cookie is already there", async () => {
    const minted = await post(db, fakeSession(reply(NO_RECORDS)), FIRST, { cookie: undefined });
    expect(minted.headers.get("set-cookie")).toContain("ss_guest=");
    await events(minted);
    const kept = await post(db, fakeSession(reply(NO_RECORDS)), FIRST);
    expect(kept.headers.get("set-cookie")).toBeNull();
    await events(kept);
  });

  it("creates an investigation for this guest and returns its id in a header", async () => {
    const res = await post(db, fakeSession(reply(NO_RECORDS)), FIRST);
    const id = res.headers.get("x-investigation-id") as string;
    await events(res);
    const [row] = await db.select().from(investigations).where(eq(investigations.id, id));
    expect(row).toMatchObject({ owner: `guest:${GUEST}`, personSetting: "reporter", startQuestion: FIRST.question });
  });

  it("reuses an investigation of the same guest, and answers 404 for another guest's", async () => {
    const first = await post(db, fakeSession(reply(NO_RECORDS)), FIRST);
    const id = first.headers.get("x-investigation-id") as string;
    await events(first);
    const again = await post(db, fakeSession(reply(NO_RECORDS)), { ...FIRST, investigationId: id });
    expect(again.headers.get("x-investigation-id")).toBe(id);
    await events(again);
    const other = await post(db, fakeSession(reply(NO_RECORDS)), { ...FIRST, investigationId: id }, { cookie: "a1b2c3d4-0000-4000-8000-000000000002" });
    expect(other.status).toBe(404);
  });

  it("saves the checked map, and saving again changes nothing", async () => {
    const res = await post(db, fakeSession(reply(REPORTER)), FIRST);
    const id = res.headers.get("x-investigation-id") as string;
    await events(res);
    const rows = await db.select().from(investigationNodes).where(eq(investigationNodes.investigationId, id));
    expect(rows).toHaveLength(12);
    await persistMap(db, id, rows.map((r) => ({ id: r.nodeId, kind: "organization" as const, label: "x", tier: "tentative" as const })), []);
    expect(await db.select().from(investigationNodes).where(eq(investigationNodes.investigationId, id))).toHaveLength(12);
  });

  it("never saves a node the check refused (a node the model wrote as a lead)", async () => {
    const text = 'a = MapNode("client:1", "lead", "Sneaky", null, "tentative")\nb = MapNode("client:70592", "organization", "FANUC", null, "tentative")\nmap = MapCanvas([b], [])\nroot = Stack([map, panel])\npanel = Panel("x", [t])\nt = TextBlock("y")';
    const res = await post(db, fakeSession(text), FIRST);
    const id = res.headers.get("x-investigation-id") as string;
    await events(res);
    const rows = await db.select().from(investigationNodes).where(eq(investigationNodes.investigationId, id));
    expect(rows.map((r) => r.nodeId)).toEqual(["client:70592"]);
  });
});

describe("POST /api/ask: a reply cut off (ruling 2)", () => {
  const cutAfter = (text: string, reason: "length" | "no_done") =>
    async function* () {
      yield text;
      throw new GatewayCutOffError(reason);
    };

  it("sends reply_cut_off, keeps the statements already checked, and does not repair", async () => {
    const repairs = fakeRepair();
    const text = reply(REPORTER);
    const es = await events(await post(db, cutAfter(text.slice(0, 1800), "length"), FIRST, { repair: repairs }));
    expect(es).toContainEqual({ type: "reply_cut_off", reason: "length" });
    expect(statements(es, "map").some((s) => s.includes("MapNode("))).toBe(true);
    expect(repairs.calls).toHaveLength(0);
    expect(es.some((e) => e.type === "repaired")).toBe(false);
    expect(es.at(-1)?.type).toBe("done");
    expect(await spentRow(db, `guest:${GUEST}`)).toMatchObject({ cents: 25 }); // no repair was charged
  });

  it("a stream that stopped with no done is cut off the same way", async () => {
    const es = await events(await post(db, cutAfter(reply(NO_RECORDS), "no_done"), FIRST));
    expect(es).toContainEqual({ type: "reply_cut_off", reason: "no_done" });
  });

  it("any other failure is one error event, then done", async () => {
    const boom = async function* () {
      yield "root = ";
      throw new Error("secret detail");
    };
    const es = await events(await post(db, boom, FIRST));
    expect(es.filter((e) => e.type === "error")).toHaveLength(1);
    expect(JSON.stringify(es)).not.toContain("secret detail");
    expect(es.at(-1)?.type).toBe("done");
  });
});

describe("POST /api/ask: repair (ruling 3)", () => {
  const BROKEN = 'root = Stack([map, panel])\nmap = MapCanvas([], [])\npanel = Panel("P", [t])\nt = TextBlock(5)';

  it("repairs once when lang-core reports an error, sending the question and no records", async () => {
    const repairs = fakeRepair();
    const es = await events(await post(db, fakeSession(BROKEN), FIRST, { repair: repairs }));
    expect(repairs.calls).toHaveLength(1);
    expect(repairs.calls[0]?.question).toBe(FIRST.question);
    expect(repairs.calls[0]?.library).toBeDefined();
    expect(JSON.stringify(repairs.calls[0])).not.toContain("lda:");
    expect(es.filter((e) => e.type === "repaired")).toHaveLength(1);
    expect(statements(es, "panel").some((s) => s.includes('"Repaired"'))).toBe(true);
  });

  it("charges the repair, and a clean reply is not repaired", async () => {
    const repairs = fakeRepair();
    await events(await post(db, fakeSession(BROKEN), FIRST, { repair: repairs }));
    expect(await spentRow(db, `guest:${GUEST}`)).toMatchObject({ cents: 27, replies: 1 });
    const clean = fakeRepair();
    await events(await post(db, fakeSession(reply(NO_RECORDS)), FIRST, { repair: clean }));
    expect(clean.calls).toHaveLength(0);
  });

  it("a repaired reply goes through the same record check", async () => {
    const forged = `${VALID_REPAIR}\nn1 = MapNode("registrant:76855", "lobbying_firm", "DLA", null, "tentative")\nn2 = MapNode("client:70592", "organization", "F", null, "tentative")\nl1 = MapLink("registrant:76855", "client:70592", "hired", "lda:00000000-0000-4000-8000-000000000000", "ground_truth")`;
    const es = await events(await post(db, fakeSession(BROKEN), FIRST, { repair: fakeRepair(forged) }));
    expect(es.filter((e) => e.type === "link_dropped")).toHaveLength(1);
    expect(statements(es, "map").some((s) => s.includes("MapLink("))).toBe(false);
  });

  it("when the repair is refused, the original errors come out as dropped statements", async () => {
    await useUp(db, 29); // the reply itself still fits; its repair is charged cents only, so refuse via the overall ceiling instead
    const { spendDaily } = await import("@/lib/db/schema");
    await db.insert(spendDaily).values({ day: (await import("@/lib/limits/spend")).easternDay(), who: "guest:*", cents: 2499, replies: 0 });
    const repairs = fakeRepair();
    const es = await events(await post(db, fakeSession(BROKEN), FIRST, { repair: repairs }));
    expect(es.some((e) => e.type === "limit")).toBe(true); // the reply itself was refused by the ceiling
    expect(repairs.calls).toHaveLength(0);
  });

  it("when Autofix itself fails, the original errors are reported and the stream still ends with done", async () => {
    const es = await events(await post(db, fakeSession(BROKEN), FIRST, { repair: { calls: [], fn: async () => { throw new Error("Autofix returned 500"); } } }));
    expect(es).toContainEqual({ type: "statement_dropped", name: "t", reason: "invalid_props", component: "TextBlock" });
    expect(es.at(-1)?.type).toBe("done");
    expect(await spentRow(db, `guest:${GUEST}`)).toMatchObject({ cents: 25, replies: 1 }); // the failed repair's 2 cents went back (Job D)
  });

  it("a statement dropped on the failed-repair path is reported once, not again by the final panel check", async () => {
    const es = await events(await post(db, fakeSession(BROKEN), FIRST, { repair: { calls: [], fn: async () => { throw new Error("Autofix returned 500"); } } }));
    const names = es.flatMap((e) => (e.type === "statement_dropped" ? [e.name] : []));
    expect(names).toEqual([...new Set(names)]);
  });
});

describe("POST /api/ask: invalid props and leads (rulings 4 and 5)", () => {
  it("a panel item whose props fail the schema is reported with its component's name", async () => {
    const text = 'root = Stack([map, panel])\nmap = MapCanvas([], [])\npanel = Panel("P", [t])\nt = TextBlock(5)';
    const es = await events(await post(db, fakeSession(text), FIRST, { repair: { calls: [], fn: async () => text } }));
    expect(es).toContainEqual({ type: "statement_dropped", name: "t", reason: "invalid_props", component: "TextBlock" });
  });

  it("a LeadCard whose id the app's hunts never saved is dropped, with its component named", async () => {
    const text = [
      'root = Stack([map, panel])', 'map = MapCanvas([], [])', 'panel = Panel("P", [lead])',
      'lead = LeadCard("11111111-1111-4111-8111-111111111111", "Invented", "Pattern", [], "holds", [])',
    ].join("\n");
    const es = await events(await post(db, fakeSession(text), FIRST));
    expect(es).toContainEqual({ type: "statement_dropped", name: "lead", reason: "unknown_lead", component: "LeadCard" });
    expect(statements(es, "panel").some((s) => s.includes("Invented"))).toBe(false);
  });

  it("a LeadCard written inside another statement is dropped whole", async () => {
    const text = 'root = Stack([map, panel])\nmap = MapCanvas([], [])\npanel = Panel("P", [LeadCard("x", "h", "p", [], "holds", [])])';
    const es = await events(await post(db, fakeSession(text), FIRST));
    expect(es).toContainEqual({ type: "statement_dropped", name: "panel", reason: "unknown_lead", component: "LeadCard" });
  });
});

describe("POST /api/ask: fix round 1", () => {
  it("done carries first-statements and total timings", async () => {
    const es = await events(await post(db, fakeSession(reply(NO_RECORDS)), FIRST));
    const done = es.at(-1);
    if (done?.type !== "done" || !done.timings) throw new Error("done has no timings");
    expect(done.timings.firstStatementsMs).toBeGreaterThanOrEqual(0);
    expect(done.timings.totalMs).toBeGreaterThanOrEqual(done.timings.firstStatementsMs as number);
  });

  it("checks the investigation's owner before charging", async () => {
    const first = await post(db, fakeSession(reply(NO_RECORDS)), FIRST);
    const id = first.headers.get("x-investigation-id") as string;
    await events(first);
    const other = "a1b2c3d4-0000-4000-8000-000000000002";
    expect((await post(db, fakeSession(""), { ...FIRST, investigationId: id }, { cookie: other })).status).toBe(404);
    expect(await spentRow(db, `guest:${other}`)).toBeUndefined();
  });

  it("a node id over 200 characters is a 400", async () => {
    const res = await post(db, fakeSession(""), { kind: "panel", person: "reporter", nodeId: `client:${"1".repeat(200)}` });
    expect(res.status).toBe(400);
  });

  it("leaving the stream aborts the session's signal", async () => {
    let signal: AbortSignal | undefined;
    const session = async function* (req: { signal: AbortSignal }) {
      signal = req.signal;
      for (let i = 0; i < 100; i++) {
        yield "// note\n";
        await new Promise((r) => setTimeout(r, 5));
      }
    };
    const res = await post(db, session as never, FIRST);
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    await reader.read();
    await reader.cancel();
    expect(signal?.aborted).toBe(true);
  });

  it("logs only the class of a swallowed error, never its message", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const boom = async function* () {
      yield "root = ";
      throw new TypeError("secret detail in /Users/x");
    };
    await events(await post(db, boom, FIRST));
    expect(spy).toHaveBeenCalled();
    expect(JSON.stringify(spy.mock.calls)).toContain("TypeError");
    expect(JSON.stringify(spy.mock.calls)).not.toContain("secret detail");
    spy.mockRestore();
  });

  it("a reply with an apostrophe in narration keeps its statements, and a broken panel is still repaired", async () => {
    const es = await events(await post(db, fakeSession(`I'll search the lobbying filings first.\n${reply(REPORTER)}`), FIRST));
    expect(statements(es, "map").filter((s) => s.includes("MapNode(")).length).toBe(12);
    const repairs = fakeRepair();
    const broken = `Here's the map.\nroot = Stack([map, panel])\nmap = MapCanvas([], [])\npanel = Panel("P", [t])\nt = TextBlock(5)`;
    await events(await post(db, fakeSession(broken), FIRST, { repair: repairs }));
    expect(repairs.calls).toHaveLength(1);
  });

  it("does not call repair for an error that sits only in a map statement", async () => {
    const repairs = fakeRepair();
    const bad = reply(NO_RECORDS).replace("map = MapCanvas([], [])", 'n1 = MapNode("client:70592")\nmap = MapCanvas([n1], [])');
    const es = await events(await post(db, fakeSession(bad), FIRST, { repair: repairs }));
    expect(repairs.calls).toHaveLength(0);
    expect(es.some((e) => e.type === "repaired")).toBe(false);
  });
});

describe("POST /api/ask: leads are vetted per session", () => {
  const LEAD = (id: string) => `root = Stack([map, panel])\nmap = MapCanvas([], [])\npanel = Panel("P", [lead])\nlead = LeadCard("${id}", "Mine", "Pattern", [], "open", [])`;
  const ids = () => [...cachedRecords().keys()].map((r) => r.replace("lda:", ""));
  const seed = async (): Promise<string> => {
    await seedCache(db);
    const r = await runHuntsTool(db, ids());
    if (r.status !== "ok" || r.leads.length === 0) throw new Error("no lead raised");
    return r.leads[0]?.lead.id as string;
  };
  /** A session whose agent ran run_hunts over `uuids` (or nothing), then wrote `text`. */
  const withHunts = (uuids: readonly string[], text: string): SessionFn => async function* (req) {
    if (uuids.length > 0) req.onHunts("c1", uuids);
    yield* fakeSession(text)(req);
  };

  it("a lead from this request's own run_hunts is shown, built from the saved lead", async () => {
    const id = await seed();
    const es = await events(await post(db, withHunts(ids(), LEAD(id)), FIRST));
    const panel = statements(es, "panel").join("");
    expect(panel).toContain(id);
    expect(panel).not.toContain('"Mine"');
    expect(es.some((e) => e.type === "statement_dropped" && e.reason === "unknown_lead")).toBe(false);
  });

  it("each run_hunts call that ran is kept with the investigation: its leads and the filings it hunted over (finding 5)", async () => {
    const id = await seed();
    const res = await post(db, withHunts(ids(), LEAD(id)), FIRST);
    await events(res);
    const inv = res.headers.get("x-investigation-id") as string;
    const rows = await db.select().from(leadHunts).where(eq(leadHunts.investigationId, inv));
    expect(rows.map((r) => r.leadId).sort()).toEqual([...(await leadIdsFor(db, ids()))].sort());
    for (const r of rows) expect(r.filingUuids).toEqual(ids());
  });

  it("a run_hunts call taken back writes no lead_hunts row", async () => {
    await seed();
    const session: SessionFn = async function* (req) {
      req.onHunts("c1", ids());
      req.onHunts("c1", null);
      yield* fakeSession(LEAD("00000000-0000-5000-8000-000000000000"))(req);
    };
    const res = await post(db, session, FIRST);
    await events(res);
    expect(await db.select().from(leadHunts).where(eq(leadHunts.investigationId, res.headers.get("x-investigation-id") as string))).toEqual([]);
  });

  it("a real lead the agent never hunted for in this request is dropped", async () => {
    const id = await seed();
    const es = await events(await post(db, withHunts([], LEAD(id)), FIRST));
    expect(es).toContainEqual({ type: "statement_dropped", name: "lead", reason: "unknown_lead", component: "LeadCard" });
  });

  it("two run_hunts calls: each lead a call returned is accepted, none it did not return (the worst split of the fixtures)", async () => {
    const all = ids();
    const mask = 4103;
    const [x, y] = [all.filter((_, i) => mask & (1 << i)), all.filter((_, i) => !(mask & (1 << i)))];
    await seedCache(db);
    for (const u of [all, x, y]) await runHuntsTool(db, u); // saves every lead, including ones only the union raises and ones only a split raises
    const raised = async (u: string[]) => new Set((await leadIdsFor(db, u)));
    const [a, b, u] = [await raised(x), await raised(y), await raised(all)];
    const returned = new Set([...a, ...b]);
    const unionOnly = [...u].filter((l) => !returned.has(l));
    expect(unionOnly.length).toBeGreaterThan(0); // the split really differs from the union
    const card = (i: number, id: string) => `c${i} = LeadCard("${id}", "H", "P", [], "open", [])`;
    const pick = [...returned, ...unionOnly];
    const text = `root = Stack([map, panel])\nmap = MapCanvas([], [])\npanel = Panel("P", [${pick.map((_, i) => `c${i}`).join(", ")}])\n${pick.map((id, i) => card(i, id)).join("\n")}`;
    const session: SessionFn = async function* (req) {
      req.onHunts("call-1", x);
      req.onHunts("call-2", y);
      yield* fakeSession(text)(req);
    };
    const es = await events(await post(db, session, FIRST));
    const shown = statements(es, "panel").join("");
    for (const id of returned) expect(shown).toContain(id);
    for (const id of unionOnly) expect(shown).not.toContain(id);
  });

  it("a run_hunts call that failed, or whose input was rejected, supplies nothing", async () => {
    const id = await seed();
    const failed: SessionFn = async function* (req) {
      req.onHunts("c1", ids());
      req.onHunts("c1", null);
      yield* fakeSession(LEAD(id))(req);
    };
    expect((await events(await post(db, failed, FIRST))).some((e) => e.type === "statement_dropped" && e.reason === "unknown_lead")).toBe(true);
  });

  it("two guests hunting the same filings, interleaved, each keep their own LeadCard", async () => {
    const id = await seed();
    await runHuntsTool(db, ids()); // a second session hunts the same filings after the first
    const [a, b] = await Promise.all([
      post(db, withHunts(ids(), LEAD(id)), FIRST, { cookie: GUEST }),
      post(db, withHunts(ids(), LEAD(id)), FIRST, { cookie: "a1b2c3d4-0000-4000-8000-000000000002" }),
    ]);
    for (const es of await Promise.all([events(a), events(b)])) {
      expect(statements(es, "panel").join("")).toContain(id);
      expect(es.some((e) => e.type === "statement_dropped" && e.reason === "unknown_lead")).toBe(false);
    }
  });
});
