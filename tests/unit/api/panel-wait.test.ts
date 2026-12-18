// A panel request tells the browser what lda.gov asked it to wait, as the source said it and nothing more (rules 5 and 8).
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import type { SessionFn } from "@/lib/ask/session";
import { handleAsk } from "@/lib/ask/handler";
import { getJson, resetHttpState, type WaitListener } from "@/lib/sources/http";
import { events, fakeRepair, fakeSession, jar, mapWith, seedCache } from "./ask-helpers";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await seedCache(db);
}, 240_000);

const NODE = "registrant:18422";
const PANEL = 'panel = Panel("A firm", [t])\nt = TextBlock("A record-based sentence.")';
const GUEST2 = "8d2e3d74-0f30-4b6d-9c79-2f8e4d0a0001";
let n = 0;
const guest = () => `7c1d2c63-9e2f-4a5c-8b68-1e7d3c9f${String(++n).padStart(4, "0")}`;

/** A fake of lib/sources/http.ts's onWait: keeps the listener so the test can say a wait, and counts who is still listening. */
function fakeWait() {
  const heard = new Set<WaitListener>();
  return { heard, onLdaWait: (fn: WaitListener) => (heard.add(fn), () => void heard.delete(fn)) };
}

const post = async (g: string, session: SessionFn, w: ReturnType<typeof fakeWait>, kind: "panel" | "first_answer" = "panel") =>
  handleAsk(
    new Request("http://localhost/api/ask", {
      method: "POST",
      body: JSON.stringify(kind === "panel" ? { kind, person: "reporter", investigationId: await mapWith(db, [NODE], g), nodeId: NODE } : { kind, person: "reporter", question: "q" }),
      headers: { "content-type": "application/json" },
    }),
    { db, cookies: jar(g), session, panelSession: session, repair: fakeRepair().fn, onLdaWait: w.onLdaWait },
  );

describe("a panel's lda.gov wait", { timeout: 60_000 }, () => {
  it("sends the seconds lda.gov asked for while the panel is open, and stops listening when it ends", async () => {
    const w = fakeWait();
    const session: SessionFn = async function* () {
      for (const fn of w.heard) fn(38, true);
      await new Promise((r) => setTimeout(r, 20));
      yield PANEL;
    };
    const es = await events(await post(guest(), session, w));
    expect(es.filter((e) => e.type === "source_wait")).toEqual([{ type: "source_wait", source: "lda", asked: true, waitSec: 38 }]);
    expect(w.heard.size).toBe(0);
  });

  it("a limit lda.gov put no number on is sent as asked: false, with no seconds", async () => {
    const w = fakeWait();
    const session: SessionFn = async function* () {
      for (const fn of w.heard) fn(5, false);
      await new Promise((r) => setTimeout(r, 20));
      yield PANEL;
    };
    const es = await events(await post(guest(), session, w));
    expect(es.filter((e) => e.type === "source_wait")).toEqual([{ type: "source_wait", source: "lda", asked: false }]);
  });

  it("a panel opened while a pause is already running hears it at once (the real gate)", async () => {
    resetHttpState();
    const replies = [new Response("{}", { status: 429, headers: { "Retry-After": "38" } }), new Response(JSON.stringify({ results: [{ a: 1 }] }))];
    await getJson("lda", new URL("https://lda.gov/api/v1/x/"), {}, { fetchImpl: async () => replies.shift()!, sleepImpl: async () => undefined });
    const res = await handleAsk(
      new Request("http://localhost/api/ask", { method: "POST", body: JSON.stringify({ kind: "panel", person: "reporter", investigationId: await mapWith(db, [NODE], GUEST2), nodeId: NODE }), headers: { "content-type": "application/json" } }),
      { db, cookies: jar(GUEST2), session: fakeSession(PANEL), panelSession: fakeSession(PANEL), repair: fakeRepair().fn },
    );
    const wait = (await events(res)).find((e) => e.type === "source_wait");
    resetHttpState();
    expect(wait).toMatchObject({ type: "source_wait", asked: true });
    expect((wait as { waitSec: number }).waitSec).toBeGreaterThan(36);
    expect((wait as { waitSec: number }).waitSec).toBeLessThanOrEqual(38);
  });

  it("stops listening the moment the person leaves, even while the panel's own await is still pending", async () => {
    const w = fakeWait();
    const session: SessionFn = async function* () {
      await new Promise((r) => setTimeout(r, 1500)); // the stall: the listener must go before it ends
      yield PANEL;
    };
    const res = await post(guest(), session, w);
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    await vi.waitFor(() => expect(w.heard.size).toBe(1));
    void reader.cancel(); // its return() queues behind the stall; the abort signal itself must release the listener
    await vi.waitFor(() => expect(w.heard.size).toBe(0), { timeout: 600 });
  });

  it("sends nothing when lda.gov asked for no wait", async () => {
    const w = fakeWait();
    const es = await events(await post(guest(), fakeSession(PANEL), w));
    expect(es.some((e) => e.type === "source_wait")).toBe(false);
    expect(w.heard.size).toBe(0);
  });

  it("stops listening when the panel fails", async () => {
    const w = fakeWait();
    const session: SessionFn = async function* () {
      throw new Error("model down");
    };
    const es = await events(await post(guest(), session, w));
    expect(es.some((e) => e.type === "error")).toBe(true);
    expect(w.heard.size).toBe(0);
  });

  it("does not listen for a first answer (its bill card already says the wait)", async () => {
    const w = fakeWait();
    let during = -1;
    const session: SessionFn = async function* () {
      during = w.heard.size;
      yield PANEL;
    };
    await events(await post(guest(), session, w, "first_answer"));
    expect(during).toBe(0);
  });
});
