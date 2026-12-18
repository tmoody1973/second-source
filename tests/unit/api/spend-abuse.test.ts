// Fix wave 1: the security review's spend findings, end to end through the route handlers, with test doubles for the model.
// C1: a burst of first answers from one guest or one network never records more than the caps allow (reserve, one at a time).
// I1: a person who leaves is never refunded, so a start-then-cancel loop is bounded by the daily caps.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { spendDaily } from "@/lib/db/schema";
import { handleAsk } from "@/lib/ask/handler";
import type { SessionFn } from "@/lib/ask/session";
import { handleTap, type TapDeps } from "@/lib/tap/handler";
import { COST_CENTS, GUEST_DAILY_REPLIES, GUEST_NETWORK_DAILY_CENTS, GUEST_OVERALL_DAILY_CENTS, ONE_AT_A_TIME_MESSAGE, WEB_DAILY_CENTS } from "@/lib/limits/config";
import { easternDay, reserveCents } from "@/lib/limits/spend";
import { networkOf, presenterCookie } from "@/lib/limits/guest";
import { NO_RECORDS, reply } from "../map/helpers";
import { events, fakeRepair, fakeSession, jar, mapWith, seedCache } from "./ask-helpers";

const FIRST = { kind: "first_answer", person: "reporter", question: "Who lobbied on the NO FAKES Act in 2026?" } as const;
const FA = reserveCents("first_answer");
let n = 0;
const guest = () => `3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e${String(++n).padStart(4, "0")}`;

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
  await seedCache(db);
}, 120_000);

const row = async (who: string) => (await db.select().from(spendDaily).where(and(eq(spendDaily.day, easternDay()), eq(spendDaily.who, who))))[0];
const NET = () => networkOf(new Headers(), easternDay()); // the network every request in these tests comes from

const ask = (g: string, session: SessionFn, body: unknown = FIRST, panelSession: SessionFn = session) =>
  handleAsk(new Request("http://localhost/api/ask", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }), {
    db, cookies: jar(g), session, panelSession, repair: fakeRepair().fn, leaseWaitMs: 0,
  });

/** A model that reports `usd` and then holds the reply until `gate` opens (or the person leaves). */
const held = (usd: number, gate: Promise<void>): SessionFn =>
  async function* (req) {
    req.onUsage?.(usd);
    await Promise.race([gate, new Promise((r) => req.signal.addEventListener("abort", r, { once: true }))]);
    if (req.signal.aborted) throw new Error("aborted");
    yield* fakeSession(reply(NO_RECORDS))(req);
  };

/** A model that never says a word: it waits for the person to leave. */
const silent: SessionFn = async function* (req) {
  await new Promise((r) => req.signal.addEventListener("abort", r, { once: true }));
  throw new Error("aborted");
};

const leave = async (res: Response) => {
  await new Promise((r) => setTimeout(r, 20)); // the pipeline is waiting on the model
  await (res.body as ReadableStream<Uint8Array>).cancel();
};

describe("C1: a burst of first answers", () => {
  it("from one guest: one runs, the others are told one answer at a time and charged nothing", async () => {
    const g = guest();
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const res = await Promise.all(Array.from({ length: 6 }, () => ask(g, held(0.3, gate))));
    const refused = res.filter((r) => r.status === 429);
    expect(refused).toHaveLength(5);
    for (const r of refused) expect(await r.json()).toEqual({ error: ONE_AT_A_TIME_MESSAGE });
    expect(await row(`guest:${g}`)).toMatchObject({ replies: 1, cents: FA }); // the reserve, while it runs
    open();
    await Promise.all(res.filter((r) => r.status === 200).map(events));
    expect(await row(`guest:${g}`)).toMatchObject({ replies: 1, cents: 30 });
  });

  it("the next answer from that guest runs once the first has ended", async () => {
    const g = guest();
    await events(await ask(g, fakeSession(reply(NO_RECORDS))));
    expect((await ask(g, fakeSession(reply(NO_RECORDS)))).status).toBe(200);
  });

  it("a person who leaves frees the guest's next answer", async () => {
    const g = guest();
    await leave(await ask(g, silent));
    expect((await ask(g, fakeSession(reply(NO_RECORDS)))).status).toBe(200);
  });

  it("from one network: only as many start as its cap can pay for in full, and what is recorded stays within the cap", async () => {
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const res = await Promise.all(Array.from({ length: 9 }, () => ask(guest(), held(0.3, gate))));
    expect(res.every((r) => r.status === 200)).toBe(true);
    expect((await row(NET()))?.cents).toBeLessThanOrEqual(GUEST_NETWORK_DAILY_CENTS); // reserved while running
    open();
    const all = await Promise.all(res.map(events));
    const limited = all.filter((es) => es.some((e) => e.type === "limit" && e.reason === "network_cap"));
    const ran = Math.floor(GUEST_NETWORK_DAILY_CENTS / FA);
    expect(limited).toHaveLength(9 - ran);
    expect(await row(NET())).toMatchObject({ cents: ran * 30, replies: ran });
  });

  it("a session that would spend past the network's cap is stopped, and only what ran is recorded", async () => {
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const signals: AbortSignal[] = [];
    const greedy: SessionFn = async function* (req) {
      signals.push(req.signal);
      req.onUsage?.(0.5);
      await Promise.race([gate, new Promise((r) => req.signal.addEventListener("abort", r, { once: true }))]);
      req.onUsage?.(0.6); // past the $1 reserve while the network is full: the top-up is refused
      await new Promise((r) => setTimeout(r, 50));
      if (req.signal.aborted) throw new Error("aborted");
      yield* fakeSession(reply(NO_RECORDS))(req);
    };
    const ran = Math.floor(GUEST_NETWORK_DAILY_CENTS / FA);
    const res = await Promise.all(Array.from({ length: ran }, () => ask(guest(), greedy)));
    open();
    await Promise.all(res.map(events));
    expect(signals.every((s) => s.aborted)).toBe(true);
    // Each spent $1.10 before it was stopped: that is recorded, and nothing more could start.
    expect((await row(NET()))?.cents).toBe(ran * 110);
  });
});

describe("I1: leaving is not refunded", () => {
  it("a first answer the person leaves before its first word keeps its estimate, and gives back the rest of the reserve", async () => {
    const g = guest();
    await leave(await ask(g, silent));
    expect(await row(`guest:${g}`)).toMatchObject({ replies: 1, cents: COST_CENTS.first_answer });
  });

  it("a panel the person leaves keeps its reply and its estimate", async () => {
    const g = guest();
    const id = await mapWith(db, ["client:70592"], g);
    await leave(await ask(g, silent, { kind: "panel", person: "reporter", investigationId: id, nodeId: "client:70592" }));
    expect(await row(`guest:${g}`)).toMatchObject({ replies: 1, cents: COST_CENTS.panel });
  });

  it("a start-then-cancel loop of taps is stopped by the guest's daily cap", async () => {
    const g = guest();
    const id = await mapWith(db, ["registrant:314237"], g);
    const quiet: TapDeps["chat"] = async function* (req) {
      await new Promise((r) => req.signal.addEventListener("abort", r, { once: true }));
      throw new Error("aborted");
    };
    const tap = () =>
      handleTap(new Request("http://localhost/api/tap", { method: "POST", body: JSON.stringify({ person: "reporter", investigationId: id, nodeId: "registrant:314237" }), headers: { "content-type": "application/json" } }), {
        db, cookies: jar(g), chat: quiet,
      });
    for (let i = 0; i < GUEST_DAILY_REPLIES; i++) await leave(await tap());
    expect(await row(`guest:${g}`)).toMatchObject({ replies: GUEST_DAILY_REPLIES, cents: GUEST_DAILY_REPLIES * COST_CENTS.tap_map });
    const last = await events(await tap());
    expect(last.map((e) => e.type)).toEqual(["limit", "done"]);
  });
});

// I3: the presenter's browser is charged on its own "presenter:*" row, so guests who use up the shared rows never lock it out.
describe("I3: the presenter's own budget", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("with the network, the overall guest ceiling and the web row all full, the presenter still gets a first answer", async () => {
    const KEY = "p".repeat(40);
    vi.stubEnv("PRESENTER_KEY", KEY);
    const value = /ss_presenter=([^;]+)/.exec(presenterCookie(KEY) as string)?.[1] as string;
    const day = easternDay();
    await db.insert(spendDaily).values([
      { day, who: NET(), cents: GUEST_NETWORK_DAILY_CENTS, replies: 0 },
      { day, who: "guest:*", cents: GUEST_OVERALL_DAILY_CENTS, replies: 0 },
      { day, who: "web:*", cents: WEB_DAILY_CENTS, replies: 0 },
    ]);
    const g = guest();
    const blocked = await events(await ask(g, fakeSession(reply(NO_RECORDS))));
    expect(blocked.some((e) => e.type === "limit")).toBe(true); // an ordinary guest is stopped
    const p = guest();
    const cookies = { get: (n: string) => (n === "ss_presenter" ? { value } : n === "ss_guest" ? { value: p } : undefined) };
    const res = await handleAsk(new Request("http://localhost/api/ask", { method: "POST", body: JSON.stringify(FIRST), headers: { "content-type": "application/json" } }), {
      db, cookies, session: fakeSession(reply(NO_RECORDS)), panelSession: fakeSession(reply(NO_RECORDS)), repair: fakeRepair().fn, leaseWaitMs: 0,
    });
    const es = await events(res);
    expect(es.some((e) => e.type === "limit")).toBe(false);
    expect(await row("presenter:*")).toMatchObject({ cents: COST_CENTS.first_answer });
    expect(await row("guest:*")).toMatchObject({ cents: GUEST_OVERALL_DAILY_CENTS }); // the shared ceiling is untouched
  });
});
