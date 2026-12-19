// The lobbying client question on the request path (decision 067). With no companies set up, "Anthropic" goes through the resolver
// on the recorded FEC summary and the recorded committee money (byClientName keeps the real client-name rule), so after a pick the
// board lists lda.gov's near client records: 54583 "AQUIA GROUP ON BEHALF OF ANTHROPIC, PBC" and 72378 "ANTHROPIC, PBC". The
// model, the panel model and Autofix throw if anything calls them.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { spendDaily } from "@/lib/db/schema";
import { ask, type AskDeps } from "@/lib/ask/run";
import { parseBody, type AskBody } from "@/lib/ask/body";
import { committeeMoney, type CommitteeMoneyQuery } from "@/lib/money/committee-money";
import { findEmployerSpellings } from "@/lib/money/resolver";
import { readCommitteeBoard } from "@/lib/share/saved-board";
import { easternDay } from "@/lib/eastern-day";
import { LIVE_BOARDS_PER_HOUR, takeLiveBoard } from "@/lib/limits/live-boards";
import { resetHttpState } from "@/lib/sources/http";
import type { StreamEvent } from "@/lib/stream/events";
import { recorded } from "@/lib/share/log";
import { takePrepaid } from "@/lib/money/cache";
import { byClientName, deps, FOUR, fx, json } from "../money/recorded";

const QUESTION = "Which Senate Banking members appear in Anthropic's money records?";
const T = new Date("2026-12-18T15:05:00Z");
const SUMMARY = fx("fec/by-employer-anthropic-2026-page1.json");
let calls = { employers: 0, money: 0, evidence: 0 };
const queries: CommitteeMoneyQuery[] = [];
const reads = (): AskDeps["committeeReads"] => ({
  money: async (q, signal) => { calls.money += 1; queries.push(q); resetHttpState(); return committeeMoney({ ...q, since: "2025-01-01" }, deps({ ...FOUR, lobbyistsOnClientForms: byClientName }), signal); },
  evidence: async () => { calls.evidence += 1; throw new Error("a company with no PAC set up reads no PAC evidence"); },
  employers: async (company) => { calls.employers += 1; return findEmployerSpellings(company, { fetchImpl: (async () => json(SUMMARY)) as unknown as typeof fetch, cycle: 2026, maxPages: 1 }); },
});

let db: Db;
let n = 0;
const guest = () => `6b4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b${String(++n).padStart(4, "0")}`;
const throwing = () => { throw new Error("no model call may be made on the committee board path"); };
const depsFor = (who: string, at = T): AskDeps => ({
  db, who: { kind: "guest", id: who }, session: throwing, panelSession: throwing, repair: throwing, signal: new AbortController().signal,
  committeeReads: reads(), committeeCompanies: [], now: () => at,
});
async function run(body: AskBody, d: AskDeps): Promise<{ id: string | null; es: StreamEvent[] }> {
  const start = await ask(body, d);
  if (start.status !== "ok") throw new Error(start.status);
  const id = start.investigationId ?? body.investigationId ?? null;
  const row = { investigationId: id!, kind: body.kind === "first_answer" ? ("first" as const) : ("panel" as const), nodeId: body.nodeId ?? null, person: body.person };
  const es: StreamEvent[] = [];
  for await (const e of id === null || start.record === false ? start.events : recorded(start.events, db, row)) es.push(e);
  return { id: start.investigationId, es };
}
const boardOf = (es: StreamEvent[]) => {
  const t = es.find((e) => e.type === "statements" && e.text.startsWith("committee_board = CommitteeBoard("));
  return t?.type === "statements" ? readCommitteeBoard(t.text) : null;
};
const isPlain = (es: StreamEvent[], words: RegExp) => es.length === 3 && es[0]?.type === "statements" && words.test(es[0].text) && es[2]?.type === "done";
const replies = async (who: string) => (await db.select().from(spendDaily).where(and(eq(spendDaily.day, easternDay(T)), eq(spendDaily.who, `guest:${who}`))))[0]?.replies ?? 0;
const slotsLeft = async () => { let k = 0; while (await takeLiveBoard(db, T)) k += 1; return k; };

/** A guest's investigation with a board built from the spelling ANTHROPIC: the client question unanswered. */
async function picked(who: string): Promise<string> {
  const { id } = await run({ kind: "first_answer", person: "reporter", question: QUESTION }, depsFor(who));
  await run({ kind: "first_answer", person: "reporter", question: QUESTION, investigationId: id!, employers: ["ANTHROPIC"] }, depsFor(who));
  return id!;
}
const confirm = (who: string, id: string, clients: number[], at = T) => run({ kind: "panel", person: "reporter", investigationId: id, nodeId: "committee:SSBK", clients }, depsFor(who, at));
const press = (who: string, id: string) => run({ kind: "panel", person: "reporter", investigationId: id, nodeId: "committee:SSBK" }, depsFor(who));

beforeAll(() => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
});
beforeEach(async () => {
  resetHttpState();
  db = await createTestDb();
  calls = { employers: 0, money: 0, evidence: 0 };
  queries.length = 0;
});

describe("the client question after a pick (decision 067)", { timeout: 60_000 }, () => {
  it("the first board asks, with lda.gov's near client records unticked; no lobbyists cell says no records found", async () => {
    const g = guest();
    const { es } = await run({ kind: "first_answer", person: "reporter", question: QUESTION, investigationId: (await run({ kind: "first_answer", person: "reporter", question: QUESTION }, depsFor(g))).id!, employers: ["ANTHROPIC"] }, depsFor(g));
    const b = boardOf(es)!;
    expect(b.clientQuestion?.near.map((c) => c.id)).toEqual([54583, 72378]);
    expect(b.clientQuestion?.answer).toBeNull();
    expect(b.rows.map((r) => r.lobbyists.kind)).not.toContain("none");
    expect(queries[0]!.company.clientIds).toBeUndefined();
  });

  it("confirming a client record re-reads the money with its lda.gov id, counts its lobbyist, and saves the answer on the board", async () => {
    const g = guest();
    const id = await picked(g);
    const { es } = await confirm(g, id, [72378]);
    expect(queries.at(-1)!.company.clientIds).toEqual([72378]);
    const b = boardOf(es)!;
    expect(b.clientQuestion?.answer).toEqual([72378]);
    expect(b.clientQuestion?.answerText).toMatch(/ANTHROPIC, PBC/);
    expect(b.rows.every((r) => r.lobbyists.kind === "none")).toBe(true); // BRIAN BALLARD's recorded gifts name none of these seats
    expect(es.some((e) => e.type === "statements" && e.text.includes("client:72378"))).toBe(true); // the confirmed client's box
    expect(es.at(-1)?.type).toBe("done");
  });

  it("the first answer wins: a later different answer shows the saved one, and reads nothing new", async () => {
    const g = guest();
    const id = await picked(g);
    await confirm(g, id, [72378]);
    const before = calls.money;
    const later = boardOf((await confirm(g, id, [54583])).es)!;
    expect(later.clientQuestion?.answer).toEqual([72378]);
    expect(calls.money).toBe(before);
    expect(boardOf((await press(g, id)).es)!.clientQuestion?.answer).toEqual([72378]); // a plain press keeps it too
  });

  it("none of these: the same reads as the unanswered board, so no slot; the lobbyists cells say no records found", async () => {
    const g = guest();
    const id = await picked(g);
    const slots = await slotsLeft();
    const b = boardOf((await confirm(g, id, [])).es)!;
    expect(b.clientQuestion?.answer).toEqual([]);
    expect(b.rows.every((r) => r.lobbyists.kind === "none")).toBe(true);
    expect(calls.money).toBe(1);
    expect(slots).toBeGreaterThan(0);
  });
});

describe("the client answer's trust rule and budget (decision 067)", { timeout: 60_000 }, () => {
  it("a client id the board did not list, too many ids, or no board to answer: one plain line, nothing read", async () => {
    const g = guest();
    const id = await picked(g);
    const before = { ...calls };
    expect(isPlain((await confirm(g, id, [99999])).es, /not on the list of client records/)).toBe(true);
    expect(isPlain((await confirm(g, id, Array.from({ length: 26 }, (_, i) => i))).es, /at most 25 client records/)).toBe(true);
    expect(calls).toEqual(before);
    const h = guest();
    const { id: early } = await run({ kind: "first_answer", person: "reporter", question: QUESTION }, depsFor(h));
    const box = await run({ kind: "panel", person: "reporter", investigationId: early!, nodeId: "committee:SSBK", clients: [72378] }, depsFor(h)).catch((e: Error) => e.message);
    expect(box).toBe("bad_node"); // no board yet: the committee box is not on the map
  });

  it("another person's investigation id is not theirs to answer for", async () => {
    const id = await picked(guest());
    const start = await ask({ kind: "panel", person: "reporter", investigationId: id, nodeId: "committee:SSBK", clients: [72378] }, depsFor(guest()));
    expect(start.status).not.toBe("ok");
    expect(calls.money).toBe(1);
  });

  it("the confirm counts one reply and takes one live slot (new reads); the same set again the same day is kept: no slot, no read", async () => {
    const g = guest();
    const id = await picked(g); // the resolver's live read took one slot; the pick used its token
    const r = await replies(g);
    await confirm(g, id, [72378]);
    expect(await replies(g)).toBe(r + 1);
    expect(calls.money).toBe(2);
    const h = guest();
    await confirm(h, await picked(h), [72378]); // kept spellings, kept board, kept confirmed board: nothing read
    expect(calls).toEqual({ employers: 1, money: 2, evidence: 0 });
    expect(await slotsLeft()).toBe(LIVE_BOARDS_PER_HOUR - 2);
  });

  it("the body takes clients only with a committee box's panel", () => {
    expect(parseBody({ kind: "first_answer", person: "reporter", question: QUESTION, clients: [1] }).ok).toBe(false);
    expect(parseBody({ kind: "panel", person: "reporter", investigationId: "6b4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b0001", nodeId: "member:W000805", clients: [1] }).ok).toBe(false);
    expect(parseBody({ kind: "panel", person: "reporter", investigationId: "6b4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b0001", nodeId: "committee:SSBK", clients: [1] }).ok).toBe(true);
  });

  it("a confirm on a cache miss in a used-up hour is refused with nothing read, the reply given back, and a leftover token left alone", async () => {
    const a = guest();
    const { id: idA } = await run({ kind: "first_answer", person: "reporter", question: QUESTION }, depsFor(a)); // live read: slot 1, token for A
    const b = guest();
    await picked(b); // kept spellings; B's pick is the cache miss: slot 2
    await run({ kind: "first_answer", person: "reporter", question: QUESTION, investigationId: idA!, employers: ["ANTHROPIC"] }, depsFor(a)); // kept board: A's token stays
    for (let i = 2; i < LIVE_BOARDS_PER_HOUR; i++) expect(await takeLiveBoard(db, T)).toBe(true);
    const r = await replies(a);
    const before = { ...calls };
    const { es } = await confirm(a, idA!, [72378]);
    expect(es.some((e) => e.type === "limit")).toBe(true);
    expect(boardOf(es)).toBeNull();
    expect(calls).toEqual(before);
    expect(await replies(a)).toBe(r);
    expect(await takePrepaid(db, idA!, easternDay(T))).toBe(true); // a box press never spends the resolver's token
  });
});

describe("a client answer belongs to its company (decision 067)", { timeout: 60_000 }, () => {
  it("a pick for another company on the same committee, in the same investigation, does not inherit the first company's client ids", async () => {
    const g = guest();
    const id = await picked(g);
    await confirm(g, id, [72378]);
    const other = "Which Senate Banking members appear in Ravelry's money records?";
    await run({ kind: "first_answer", person: "reporter", question: other, investigationId: id }, depsFor(g)); // its own list (the stub answers any name)
    const { es } = await run({ kind: "first_answer", person: "reporter", question: other, investigationId: id, employers: ["ANTHROPIC"] }, depsFor(g));
    expect(queries.at(-1)!.company.clientName).toBe("Ravelry");
    expect(queries.at(-1)!.company.clientIds).toBeUndefined();
    expect(boardOf(es)!.clientQuestion?.answer ?? null).toBeNull();
  });
});
