// Task 12, fix round 1: the "after the reply" log line names each lap for what it timed, numbers only. When the reply throws,
// there is no "reply" lap: the time up to the error and the error's own map are said as such, never folded into "settle".
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import type { SessionFn } from "@/lib/ask/session";
import { handleAsk } from "@/lib/ask/handler";
import { events, fakeRepair, fakeSession, jar, seedCache } from "./ask-helpers";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await seedCache(db);
}, 240_000);
afterEach(() => vi.restoreAllMocks());

let n = 0;
const guest = () => `5a1d2c63-9e2f-4a5c-8b68-1e7d3c9f${String(++n).padStart(4, "0")}`;
const ask = async (session: SessionFn) => {
  const g = guest();
  const res = await handleAsk(new Request("http://localhost/api/ask", { method: "POST", body: JSON.stringify({ kind: "first_answer", person: "reporter", question: "q" }), headers: { "content-type": "application/json" } }), { db, cookies: jar(g), session, panelSession: session, repair: fakeRepair().fn });
  await events(res);
};
const timingLine = (spy: { mock: { calls: unknown[][] } }): string => spy.mock.calls.map((c: unknown[]) => String(c[0])).find((l: string) => l.startsWith("ask: after the reply, ms ")) ?? "";

describe("the after-the-reply log line", { timeout: 60_000 }, () => {
  it("a reply that ends normally: reply, then each step after it", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    await ask(fakeSession('panel = Panel("A firm", [t])\nt = TextBlock("A record-based sentence.")'));
    expect(timingLine(info)).toMatch(/^ask: after the reply, ms reply=\d+ finish_map=\d+ reply_check=\d+ dropped_leads=\d+ settle=\d+ persist_map=\d+ record_hunts=\d+ card_finish=\d+$/);
  });

  it("a reply that throws: until_error and error_map, no reply lap, and settle times only settling", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const session: SessionFn = async function* () {
      throw new Error("model down");
    };
    await ask(session);
    expect(timingLine(info)).toMatch(/^ask: after the reply, ms until_error=\d+ error_map=\d+ settle=\d+ persist_map=\d+ record_hunts=\d+ card_finish=\d+$/);
  });
});
