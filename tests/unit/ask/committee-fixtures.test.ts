// The committee board streams the workspace tests and the tap e2e serve (tests/fixtures/streams/committee-*.ndjson): the server's
// own output, from the real request path on the recordings (tests/unit/money/recorded.ts), with no model. This test keeps each file
// equal to what the server sends (WRITE_FIXTURES=1 rewrites them). Only `done`'s timings and an activity's `atMs` are fixed at 0:
// they are clock readings.
import { readFileSync, writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { ask, type AskDeps } from "@/lib/ask/run";
import type { AskBody } from "@/lib/ask/body";
import { committeeMoney } from "@/lib/money/committee-money";
import { findEmployerSpellings } from "@/lib/money/resolver";
import { recorded } from "@/lib/share/log";
import { resetHttpState } from "@/lib/sources/http";
import type { StreamEvent } from "@/lib/stream/events";
import { byClientName, deps, FOUR, fx, json, recordedEvidence } from "../money/recorded";

export const COMMITTEE_QUESTION = "Which Senate Banking members appear in Anthropic's money records?";
const GUEST = "8d3f2e51-4c6b-4a7f-9e0d-1b2c3d4e5f60";
const READ_AT = new Date("2026-12-18T15:05:00Z");

let db: Db;
beforeAll(async () => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
  db = await createTestDb();
}, 240_000);

const throwing = () => { throw new Error("no model call"); };
const SUMMARY = fx("fec/by-employer-anthropic-2026-page1.json"); // FEC's employer summary, read live on 2026-12-19
const depsFor = (): AskDeps => ({
  db, who: { kind: "guest", id: GUEST }, session: throwing, panelSession: throwing, repair: throwing, signal: new AbortController().signal,
  committeeReads: {
    money: async (q) => (resetHttpState(), committeeMoney({ ...q, since: "2025-01-01" }, deps({ ...FOUR, lobbyistsOnClientForms: byClientName }))),
    evidence: (co) => recordedEvidence(co),
    employers: (co) => findEmployerSpellings(co, { fetchImpl: (async () => json(SUMMARY)) as unknown as typeof fetch, cycle: 2026, maxPages: 1 }),
  },
  now: () => READ_AT, // the board's footer says when its filings were read (decision 064): a fixed time keeps the files stable
});

/** `extra`: other deps (no companies set up, for the picker's streams); `keep`: saved in the log as the handler saves it. */
async function run(body: AskBody, extra: Partial<AskDeps> = {}, keep = false): Promise<{ id: string; text: string }> {
  const start = await ask(body, { ...depsFor(), ...extra });
  if (start.status !== "ok" || start.investigationId === null) throw new Error("no investigation");
  const id = start.investigationId;
  const row = { investigationId: id, kind: "first" as const, nodeId: null, person: body.person };
  const es: StreamEvent[] = [];
  for await (const e of keep ? recorded(start.events, db, row) : start.events) es.push(e.type === "done" ? { type: "done", timings: { firstStatementsMs: 0, totalMs: 0 } } : e.type === "activity" ? { ...e, atMs: 0 } : e);
  return { id: start.investigationId, text: es.map((e) => JSON.stringify(e)).join("\n") + "\n" };
}

const guard = (name: string, text: string) => {
  const path = `tests/fixtures/streams/${name}.ndjson`;
  if (process.env.WRITE_FIXTURES === "1") writeFileSync(path, text);
  expect(readFileSync(path, "utf8")).toBe(text);
};

describe("the committee board stream fixtures", { timeout: 60_000 }, () => {
  it("are the server's own first answer, and its answers to yes and no on the committee box", async () => {
    const first = await run({ kind: "first_answer", person: "reporter", question: COMMITTEE_QUESTION });
    guard("committee-first-ssbk", first.text);
    const press = (pacAnswer: "yes" | "no") => run({ kind: "panel", person: "reporter", investigationId: first.id, nodeId: "committee:SSBK", pacAnswer });
    guard("committee-yes-ssbk", (await press("yes")).text);
    guard("committee-no-ssbk", (await press("no")).text);
  });
});

describe("the employer picker stream fixtures (decision 066)", { timeout: 60_000 }, () => {
  it("are the server's own resolver step for a company not set up, and its board built from a pick", async () => {
    const none = { committeeCompanies: [] }; // Anthropic as a company not set up: the resolver path, on FEC's real summary
    const listed = await run({ kind: "first_answer", person: "reporter", question: COMMITTEE_QUESTION }, none, true);
    guard("committee-employers-ssbk", listed.text);
    const picked = await run({ kind: "first_answer", person: "reporter", question: COMMITTEE_QUESTION, investigationId: listed.id, employers: ["ANTHROPIC", "ANTHROPIC PBC"] }, none, true);
    guard("committee-picked-ssbk", picked.text);
    // Decision 067: the board's client question answered with lda.gov client 72378 ("ANTHROPIC, PBC") on the committee box.
    const clients = await run({ kind: "panel", person: "reporter", investigationId: listed.id, nodeId: "committee:SSBK", clients: [72378] }, none);
    guard("committee-clients-ssbk", clients.text);
  });
});
