// Task 29: while the agent works, the stream carries what it is doing, from its own events, before any statement exists.
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import type { SessionFn } from "@/lib/ask/session";
import { REPORTER, reply } from "../map/helpers";
import { events, post, seedCache } from "./ask-helpers";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
  await seedCache(db);
}, 60_000);

const FIRST = { kind: "first_answer", person: "reporter", question: "Who lobbied on the NO FAKES Act in 2026?" } as const;

describe("POST /api/ask: activity", () => {
  it("sends a search's activity as it happens, before the reply's first statement, stamped with the time", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const session: SessionFn = async function* (req) {
      req.onActivity?.({ id: "c1", step: "search_lobbying", state: "running", source: "lda" });
      await gate; // the tool is still running: no text yet
      req.onActivity?.({ id: "c1", step: "search_lobbying", state: "done", source: "lda", count: 41 });
      yield reply(REPORTER);
    };
    const res = await post(db, session, FIRST);
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const first = JSON.parse(new TextDecoder().decode((await reader.read()).value));
    expect(first).toMatchObject({ type: "activity", id: "c1", step: "search_lobbying", state: "running", source: "lda" });
    expect(typeof first.atMs).toBe("number");
    release();
    await reader.cancel();
  });

  it("keeps activity and statements in the order they happened, and ends with done", async () => {
    const session: SessionFn = async function* (req) {
      req.onActivity?.({ id: "c1", step: "search_lobbying", state: "done", source: "lda", count: 41 });
      yield reply(REPORTER);
      req.onActivity?.({ id: "model:2", step: "model", state: "done" });
    };
    const es = await events(await post(db, session, FIRST));
    const kinds = es.map((e) => (e.type === "activity" ? `activity:${e.id}` : e.type));
    expect(kinds[0]).toBe("activity:c1");
    expect(kinds.indexOf("activity:model:2")).toBeGreaterThan(kinds.indexOf("statements"));
    expect(kinds.at(-1)).toBe("done");
  });
});
