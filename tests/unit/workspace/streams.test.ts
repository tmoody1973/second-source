// The NDJSON streams the workspace e2e replays (tests/e2e/workspace.spec.ts). Each is what /api/ask or /api/tap sends for a
// recorded Phase 0 reply, run through the real pipeline with a fake model and an in-memory database: no network, no model.
// The committed files must match what the pipeline sends today; UPDATE_STREAMS=1 rewrites them.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { createInvestigation, persistMap } from "@/lib/ask/persist";
import { handleTap } from "@/lib/tap/handler";
import { encodeEvent, type StreamEvent } from "@/lib/stream/events";
import { chunked, GEMINI_DEEPER, GEMINI_TAP, nodeIdsOf, REPORTER, reply } from "../map/helpers";
import { events, fakeSession, GUEST, jar, post, seedCache } from "../api/ask-helpers";

const DIR = "tests/fixtures/streams";
// No Autofix in a replay: a repair would put words in the panel that no recorded reply wrote.
const noRepair = { calls: [], fn: async (): Promise<string> => { throw new Error("no repair in a replay"); } };
let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await seedCache(db);
}, 240_000);

/** done's timings are wall-clock; they are fixed so the file is stable. */
const stable = (es: StreamEvent[]): string =>
  es.map((e) => encodeEvent(e.type === "done" ? { type: "done", timings: { firstStatementsMs: 1, totalMs: 2 } } : e)).join("");

function compare(name: string, es: StreamEvent[]): void {
  const path = `${DIR}/${name}.ndjson`;
  const text = stable(es);
  if (process.env.UPDATE_STREAMS === "1" || !existsSync(path)) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(path, text);
  }
  expect(readFileSync(path, "utf8")).toBe(text);
}

async function savedInvestigation(): Promise<string> {
  const id = await createInvestigation(db, `guest:${GUEST}`, { title: "t", startQuestion: "q", personSetting: "reporter" });
  const ids = nodeIdsOf(reply(REPORTER));
  const kind = (i: string) => (i.startsWith("registrant:") ? "lobbying_firm" : "organization");
  await persistMap(db, id, ids.map((i) => ({ id: i, kind: kind(i) as "organization", label: i, tier: "ground_truth" as const })), []);
  return id;
}

describe("recorded workspace streams", () => {
  it("first answer (the reporter fixture)", async () => {
    const res = await post(db, fakeSession(reply(REPORTER)), { kind: "first_answer", person: "reporter", question: "Who started lobbying on AI bills this year?" }, { repair: noRepair });
    const es = await events(res);
    expect(es.some((e) => e.type === "statements" && e.target === "map")).toBe(true);
    compare("first-answer", es);
  });

  it("tap on INVARIANT LLC (the Gemini tap fixture)", async () => {
    const id = await savedInvestigation();
    const res = await handleTap(
      new Request("http://localhost/api/tap", { method: "POST", body: JSON.stringify({ person: "reporter", investigationId: id, nodeId: "registrant:314237" }) }),
      { db, cookies: jar(GUEST), chat: () => chunked(reply(GEMINI_TAP), 40) },
    );
    const es = await events(res);
    expect(es.some((e) => e.type === "statements" && e.target === "map")).toBe(true);
    compare("tap-invariant", es);
  });

  it("panel for INVARIANT LLC (the Gemini deeper fixture)", async () => {
    const id = await savedInvestigation();
    const res = await post(db, fakeSession(reply(GEMINI_DEEPER)), { kind: "panel", person: "reporter", investigationId: id, nodeId: "registrant:314237" }, { repair: noRepair });
    const es = await events(res);
    expect(es.some((e) => e.type === "statements" && e.target === "panel")).toBe(true);
    compare("panel-invariant", es);
  });
});
