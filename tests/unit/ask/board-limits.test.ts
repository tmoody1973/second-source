// The committee board's limits and cache on the request path (decision 064). Every board build counts one reply on the guest's
// daily allowance; only a build that reads the sources (a cache miss) takes one of the app-wide live boards an hour. The reads
// are the real committeeMoney and pacEvidence over the recordings (tests/unit/money/recorded.ts), counted twice: each call of a
// source function, and each HTTP page through lib/sources/http.ts getJson (the recordings answer it; nothing leaves the
// machine). The model, the panel model and Autofix throw if anything calls them. PGlite with the real migrations, one per test.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { spendDaily } from "@/lib/db/schema";
import { ask, type AskDeps } from "@/lib/ask/run";
import type { AskBody } from "@/lib/ask/body";
import { committeeMoney, type MoneyDeps } from "@/lib/money/committee-money";
import { getCachedBoard } from "@/lib/money/cache";
import { easternDay } from "@/lib/eastern-day";
import { LIVE_BOARDS_PER_HOUR, liveBoardsMessage, takeLiveBoard } from "@/lib/limits/live-boards";
import { GUEST_DAILY_REPLIES, PERSON_CAP_MESSAGE } from "@/lib/limits/config";
import { resetHttpState } from "@/lib/sources/http";
import type { StreamEvent } from "@/lib/stream/events";
import { recorded } from "@/lib/share/log";
import { savedBoardOf, type SavedBoard } from "@/lib/share/saved-board";
import { createShare, readShare } from "@/lib/share/store";
import { deps, FOUR, recordedEvidence } from "../money/recorded";

/** HTTP pages asked of each source through getJson, by every reader in this file. */
const pages = vi.hoisted(() => ({ fec: 0, lda: 0 } as Record<string, number>));
vi.mock("@/lib/sources/http", async (load) => {
  const real = await load<typeof import("@/lib/sources/http")>();
  return { ...real, getJson: (source: string, ...rest: [URL, RequestInit, object?]) => { pages[source] = (pages[source] ?? 0) + 1; return real.getJson(source as "fec", ...rest); } };
});

const QUESTION = "Which Senate Banking members appear in Anthropic's money records?";
const T = new Date("2026-12-18T15:05:00Z"); // 10:05 am Eastern
const minutes = (n: number) => new Date(T.getTime() + n * 60_000);

/** Source function calls, by source: the money's eight readers and the evidence's two. */
const FEC_READS = ["getCandidateCommittees", "getEmployerGifts", "getJointTransfers", "getDisbursements", "getContributionsFrom", "getUnlinkedJointGifts"] as const;
const LDA_READS = ["lobbyistsOnClientForms", "getContributionsByLobbyist"] as const;
let calls = { fec: 0, lda: 0, money: 0, evidence: 0 };
const counted = (d: Partial<MoneyDeps>): Partial<MoneyDeps> => {
  const out: Record<string, unknown> = { ...d };
  for (const [source, names] of [["fec", FEC_READS], ["lda", LDA_READS]] as const) {
    for (const name of names) {
      const f = d[name] as (...a: unknown[]) => Promise<unknown>;
      out[name] = (...a: unknown[]) => { calls[source] += 1; return f(...a); };
    }
  }
  return out as Partial<MoneyDeps>;
};
const reads = (over: Partial<MoneyDeps> = {}): AskDeps["committeeReads"] => ({
  money: async (q, signal) => {
    calls.money += 1;
    resetHttpState(); // each read is a fresh minute for the shared limiter, as in the money tests
    return committeeMoney({ ...q, since: "2025-01-01" }, counted(deps({ ...FOUR, ...over })), signal);
  },
  evidence: async (co) => {
    calls.evidence += 1;
    calls.fec += 1; // the FEC committee record
    calls.lda += 1; // the company's own LD-203 reports
    return recordedEvidence(co);
  },
});

let db: Db;
let n = 0;
const guest = () => `9d3e2f51-4c6b-4a7f-9e0d-1b2c3d4e${String(++n).padStart(4, "0")}`;
beforeAll(() => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
});
beforeEach(async () => {
  resetHttpState();
  db = await createTestDb();
  calls = { fec: 0, lda: 0, money: 0, evidence: 0 };
  pages.fec = 0;
  pages.lda = 0;
}, 60_000);

const throwing = () => { throw new Error("no model call may be made on the committee board path"); };
type Opts = { at?: Date; reads?: AskDeps["committeeReads"]; signal?: AbortSignal; fallbackBoard?: AskDeps["fallbackBoard"] };
const depsFor = (who: string, o: Opts = {}): AskDeps => ({
  db, who: { kind: "guest", id: who }, session: throwing, panelSession: throwing, repair: throwing, signal: o.signal ?? new AbortController().signal,
  committeeReads: o.reads ?? reads(), now: () => o.at ?? T, ...(o.fallbackBoard ? { fallbackBoard: o.fallbackBoard } : {}),
});
async function run(body: AskBody, d: AskDeps): Promise<{ id: string | null; es: StreamEvent[] }> {
  const start = await ask(body, d);
  if (start.status !== "ok") throw new Error(start.status);
  const id = start.investigationId ?? body.investigationId ?? null;
  const row = { investigationId: id!, kind: body.kind === "first_answer" ? ("first" as const) : ("panel" as const), nodeId: body.nodeId ?? null, person: body.person };
  const es: StreamEvent[] = [];
  for await (const e of id === null || start.record === false ? start.events : recorded(start.events, db, row)) es.push(e); // as the handler
  return { id: start.investigationId, es };
}
const first = (who: string, o?: Opts) => run({ kind: "first_answer", person: "reporter", question: QUESTION }, depsFor(who, o));
const pressed = (who: string, investigationId: string, pacAnswer?: "yes" | "no", o?: Opts) =>
  run({ kind: "panel", person: "reporter", investigationId, nodeId: "committee:SSBK", ...(pacAnswer ? { pacAnswer } : {}) }, depsFor(who, o));

const panelText = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" && e.target === "panel" ? [e.text] : [])).join("\n");
const isBoard = (es: StreamEvent[]) => panelText(es).startsWith("committee_board = CommitteeBoard(");
const replies = async (who: string, day = easternDay(T)) => (await db.select().from(spendDaily).where(and(eq(spendDaily.day, day), eq(spendDaily.who, `guest:${who}`))))[0]?.replies ?? 0;
const fillHour = async (at: Date, already = 0) => { for (let i = already; i < LIVE_BOARDS_PER_HOUR; i++) expect(await takeLiveBoard(db, at)).toBe(true); };
const snapshot = () => ({ ...calls, pages: { ...pages } });
const NO_READS = { fec: 0, lda: 0, money: 0, evidence: 0, pages: { fec: 0, lda: 0 } };

/** The note's first sentence is the refusal's own line, so the reason is on the first screen; the limit event still comes last. */
const opensWithLimit = (es: StreamEvent[]) => {
  const limit = es.find((e) => e.type === "limit");
  const note = es.find((e) => e.type === "statements" && e.text.startsWith("fallback_note = TextBlock("));
  return limit?.type === "limit" && note?.type === "statements" && note.text.startsWith(`fallback_note = TextBlock(${JSON.stringify(`${limit.message} No fresh board was built, so this is `)}`.slice(0, -1));
};

/** A saved example made the app's own way the day before T: a live board, yes on the PAC, the Share path; then counters reset. */
async function savedExample(): Promise<SavedBoard> {
  const g = guest();
  const yesterday = { at: new Date(T.getTime() - 86_400_000) };
  const { id } = await first(g, yesterday);
  await pressed(g, id!, "yes", yesterday);
  const made = await createShare(db, `guest:${g}`, id!);
  if (made.status !== "ok") throw new Error(made.status);
  const share = await readShare(db, made.id);
  const board = savedBoardOf({ ...share!, savedAt: "2026-12-17T15:30:00.000Z" });
  if (!board) throw new Error("no saved board in the share");
  resetHttpState();
  calls = { fec: 0, lda: 0, money: 0, evidence: 0 };
  pages.fec = 0;
  pages.lda = 0;
  return board;
}

describe("the cache on the request path", { timeout: 120_000 }, () => {
  it("a first board, then yes, then a no that the saved yes overrules, then a bare press: one set of source reads in all", async () => {
    const g = guest();
    const { id, es } = await first(g);
    expect(isBoard(es)).toBe(true);
    const once = snapshot();
    // Measured on the recordings (4 stand-in seats, the Anthropic company): see decision 064 for what this means live.
    expect(once).toEqual({ fec: 8, lda: 3, money: 1, evidence: 1, pages: { fec: 34, lda: 4 } });
    for (const answer of ["yes", "no", undefined] as const) {
      const later = await pressed(g, id!, answer, { at: minutes(10) });
      expect(isBoard(later.es)).toBe(true);
      expect(later.es.some((e) => e.type === "error" || e.type === "limit")).toBe(false);
      expect(later.es.some((e) => e.type === "activity")).toBe(false); // a kept build reads nothing, so no read step is shown
    }
    expect(es.filter((e) => e.type === "activity").length).toBe(2); // the live one: started, then finished
    expect(snapshot()).toEqual(once);
    expect(await replies(g)).toBe(4); // every build counts on the guest's allowance, the cached ones too
  });

  it("the board says when its filings were read, and a cached board keeps the first read's time", async () => {
    const g = guest();
    const { id, es } = await first(g);
    expect(panelText(es)).toContain("Read from the FEC and lda.gov filings on 2026-12-18 at 10:05 am Eastern.");
    const later = await pressed(g, id!, "yes", { at: minutes(30) });
    expect(panelText(later.es)).toContain("Read from the FEC and lda.gov filings on 2026-12-18 at 10:05 am Eastern.");
    expect(panelText(later.es)).not.toContain("10:35");
  });

  it("the next day is a miss: a board is never served from a previous day's read", async () => {
    const g = guest();
    const { id } = await first(g);
    const before = snapshot();
    const nextDay = new Date("2026-12-19T15:05:00Z");
    const later = await pressed(g, id!, undefined, { at: nextDay });
    expect(isBoard(later.es)).toBe(true);
    expect(calls.money).toBe(before.money + 1);
    expect(panelText(later.es)).toContain("on 2026-12-19 at 10:05 am Eastern.");
  });

  it("the day turns at midnight Eastern, not UTC: 11:30 pm Eastern is still the same day's board", async () => {
    const g = guest();
    const { id } = await first(g);
    const late = new Date("2026-12-19T04:30:00Z"); // 11:30 pm Eastern on the 18th
    await pressed(g, id!, undefined, { at: late });
    expect(calls.money).toBe(1);
    expect(await getCachedBoard(db, { committeeCode: "SSBK", companySlug: "anthropic", day: "2026-12-18" })).not.toBeNull();
  });

  it("a person who leaves mid-read stops the reads, and nothing is cached", async () => {
    const ctrl = new AbortController();
    const leaving = reads({ getCandidateCommittees: async () => { ctrl.abort(); return { status: "ok", rows: [], fetchedAt: "t" }; } });
    const start = await ask({ kind: "first_answer", person: "reporter", question: QUESTION }, depsFor(guest(), { reads: leaving, signal: ctrl.signal }));
    if (start.status !== "ok") throw new Error(start.status);
    const es: StreamEvent[] = [];
    for await (const e of start.events) es.push(e);
    expect(es.filter((e) => e.type === "statements")).toEqual([]);
    expect(calls.fec).toBe(2); // the candidate committees, and the evidence's committee record read beside it; nothing after the abort
    expect(calls.lda).toBe(1); // the evidence's own reports only
    expect(await getCachedBoard(db, { committeeCode: "SSBK", companySlug: "anthropic", day: "2026-12-18" })).toBeNull();
  });
});

describe("the app-wide live boards an hour", { timeout: 120_000 }, () => {
  it(`the ${LIVE_BOARDS_PER_HOUR + 1}th live board in an hour is refused with one plain line: no read, no investigation, no reply counted`, async () => {
    await fillHour(T);
    const g = guest();
    const { id, es } = await first(g);
    expect(id).toBeNull();
    expect(es).toEqual([{ type: "limit", reason: "live_boards", message: liveBoardsMessage(T) }, expect.objectContaining({ type: "done" })]);
    expect(liveBoardsMessage(T)).toBe("Fresh committee boards are paused: this app has made its 10 fresh reads of the filings for this hour. They resume at 11:00 am Eastern, in about 55 minutes.");
    expect(JSON.stringify(es).toLowerCase()).not.toContain("no records found");
    expect(snapshot()).toEqual(NO_READS);
    expect(await replies(g)).toBe(0);
  });

  // Final review D5: the presenter (ss_presenter cookie checked against PRESENTER_KEY) is never refused by the hourly cap; the
  // presenter's own daily row still applies (lib/limits/spend.ts), and a guest in the same full hour is still refused.
  it("the presenter builds a fresh board in a used-up hour; a guest in the same hour is refused", async () => {
    await fillHour(T);
    const visitor = await first(guest()); // first: once the presenter's board is read, today's reads are kept for everyone
    expect(visitor.es[0]).toEqual({ type: "limit", reason: "live_boards", message: liveBoardsMessage(T) });
    const presenter = await run({ kind: "first_answer", person: "reporter", question: QUESTION }, { ...depsFor(guest()), who: { kind: "guest", id: guest(), presenter: true } });
    expect(isBoard(presenter.es)).toBe(true);
    expect(presenter.es.some((e) => e.type === "limit")).toBe(false);
    expect(calls.money).toBe(1); // a fresh read
  });

  it("a live board takes one of the hour's boards; a cached one does not, and is served when the hour's boards are used up", async () => {
    const g = guest();
    const { id } = await first(g); // live: takes one
    await fillHour(T, 1);
    expect(await takeLiveBoard(db, T)).toBe(false);
    const before = snapshot();
    const later = await pressed(g, id!, "yes", { at: minutes(20) });
    expect(isBoard(later.es)).toBe(true);
    expect(snapshot()).toEqual(before);
    expect(await replies(g)).toBe(2);
  });

  it("the hour rolls over at the top of the hour", async () => {
    const late = new Date("2026-12-18T15:59:30Z");
    await fillHour(late);
    expect((await first(guest(), { at: late })).es[0]).toMatchObject({ type: "limit", reason: "live_boards" });
    expect(liveBoardsMessage(late)).toContain("in about 1 minute.");
    const { es } = await first(guest(), { at: new Date("2026-12-18T16:00:00Z") });
    expect(isBoard(es)).toBe(true);
    expect(calls.money).toBe(1);
  });

  it("refused with a saved board that matches what was asked: a note, the saved board as saved, then the line; no read, nothing made", async () => {
    const saved = await savedExample();
    await fillHour(T);
    const fallbackBoard = vi.fn(async () => saved);
    const { id, es } = await first(guest(), { fallbackBoard });
    expect(fallbackBoard).toHaveBeenCalledWith({ committeeCode: "SSBK", companySlug: "anthropic", day: "2026-12-18" });
    expect(id).toBeNull(); // nothing made, so nothing saved: the board is a saved copy already
    expect(es.filter((e) => e.type === "statements" && e.target === "map")).toEqual([]);
    expect(es.some((e) => e.type === "committee_confirm")).toBe(false); // no PAC answer is saved for the visitor
    const text = panelText(es);
    expect(text).toContain("so this is the saved example board for the same committee and company, saved Dec 17, 2026.");
    expect(opensWithLimit(es)).toBe(true);
    expect(text).toContain("Read from the FEC and lda.gov filings on 2026-12-17 at 10:05 am Eastern."); // its own read time, not now
    expect(text).not.toContain("2026-12-18");
    expect(text).toContain("The person who saved this answered yes.");
    expect(text).not.toMatch(/You said|You answered|your answer/i);
    expect(text).toContain('committee_board = CommitteeBoard({code: "SSBK"');
    expect(text).toContain('panel = Panel("Saved example: Which Senate Banking members appear in Anthropic\'s money records?", [fallback_note, committee_board], "Committee")');
    const types = es.map((e) => e.type);
    expect(types.slice(-2)).toEqual(["limit", "done"]);
    expect(types.lastIndexOf("statements")).toBeLessThan(types.indexOf("limit")); // a limit stops the browser drawing what follows
    expect(es.find((e) => e.type === "limit")).toMatchObject({ reason: "live_boards" });
    expect(snapshot()).toEqual(NO_READS);
  });

  it("refused with a saved board for another committee: drawn under its OWN committee, with a line saying it answers a different question", async () => {
    const saved = await savedExample();
    await fillHour(T);
    const asked = "Which Senate Committee on Finance members appear in Anthropic's money records?";
    const { id, es } = await run({ kind: "first_answer", person: "reporter", question: asked }, depsFor(guest(), { fallbackBoard: async () => saved }));
    expect(id).toBeNull();
    const text = panelText(es);
    expect(text).toContain(`so this is a saved example for a different question, \\"${QUESTION}\\", saved Dec 17, 2026. It is not a board for Senate Committee on Finance and Anthropic.`);
    expect(text).toContain('committee_board = CommitteeBoard({code: "SSBK"'); // the saved board's own committee, never relabelled as the one asked
    expect(text).not.toContain('code: "SSFI"');
    expect(text).not.toContain(`Panel(${JSON.stringify(asked)}`);
    expect(opensWithLimit(es)).toBe(true);
    expect(text).toContain("Read from the FEC and lda.gov filings on 2026-12-17 at 10:05 am Eastern.");
    expect(text).toContain("The person who saved this answered yes.");
    expect(es.map((e) => e.type).slice(-2)).toEqual(["limit", "done"]);
    expect(snapshot()).toEqual(NO_READS);
  });

  it("refused with a saved board whose PAC answer is not the visitor's: the line says its PAC column follows the saver's answer", async () => {
    const saved = await savedExample();
    const g = guest();
    const { id } = await first(g);
    await pressed(g, id!, "no"); // the visitor's first saved answer is no
    await db.update(spendDaily).set({ replies: GUEST_DAILY_REPLIES }).where(eq(spendDaily.who, `guest:${g}`));
    const before = snapshot();
    const later = await pressed(g, id!, "no", { at: minutes(5), fallbackBoard: async () => saved });
    const text = panelText(later.es);
    expect(text).toContain("but the person who saved it answered yes to the PAC question and you answered no: its PAC column follows their answer, not yours.");
    expect(opensWithLimit(later.es)).toBe(true);
    expect(text).toContain("The person who saved this answered yes.");
    expect(later.es.find((e) => e.type === "limit")).toMatchObject({ reason: "person_cap" });
    expect(snapshot()).toEqual(before);
  });
});

describe("the guest's daily allowance", { timeout: 120_000 }, () => {
  it("used up: the person cap's own line, no read, and not even a cached board", async () => {
    const g = guest();
    const { id } = await first(g);
    await db.update(spendDaily).set({ replies: GUEST_DAILY_REPLIES }).where(eq(spendDaily.who, `guest:${g}`));
    const before = snapshot();
    const later = await pressed(g, id!, "yes", { at: minutes(5) });
    expect(later.es).toEqual([{ type: "limit", reason: "person_cap", message: PERSON_CAP_MESSAGE }, expect.objectContaining({ type: "done" })]);
    expect(snapshot()).toEqual(before);
    const fresh = await first(guest()); // another guest still gets the cached board
    expect(isBoard(fresh.es)).toBe(true);
  });

  it("used up before any board: the line, no read, no investigation", async () => {
    const g = guest();
    await db.insert(spendDaily).values({ day: easternDay(T), who: `guest:${g}`, cents: 0, replies: GUEST_DAILY_REPLIES });
    const { id, es } = await first(g);
    expect(id).toBeNull();
    expect(es[0]).toMatchObject({ type: "limit", reason: "person_cap" });
    expect(snapshot()).toEqual(NO_READS);
  });

  it("a refusal for the hour gives the guest's reply back", async () => {
    await fillHour(T);
    const g = guest();
    await first(g);
    await first(g);
    expect(await replies(g)).toBe(0);
  });
});

describe("a build that fails after the charge (final review B, ledger Task 9 Minor 2)", { timeout: 120_000 }, () => {
  it("gives the reply back once and keeps the live slot the read took", async () => {
    const g = guest();
    const failing = { money: async () => { throw new Error("boom"); }, evidence: recordedEvidence };
    const { es } = await first(g, { reads: failing });
    expect(es.some((e) => e.type === "error")).toBe(true);
    expect(await replies(g)).toBe(0);
    await fillHour(T, 1); // the failed read still holds one of the hour's boards
    expect(await takeLiveBoard(db, T)).toBe(false);
    // Once only: a guest with 5 replies counted is back at 5, not 4, after a failing build.
    const h = guest();
    await db.insert(spendDaily).values({ day: easternDay(T), who: `guest:${h}`, cents: 0, replies: 5 });
    await first(h, { reads: failing });
    expect(await replies(h)).toBe(5);
  });
});

describe("what a refused read never does", () => {
  it("never caches anything", async () => {
    await fillHour(T);
    await first(guest());
    expect(await getCachedBoard(db, { committeeCode: "SSBK", companySlug: "anthropic", day: "2026-12-18" })).toBeNull();
  }, 120_000);
});
