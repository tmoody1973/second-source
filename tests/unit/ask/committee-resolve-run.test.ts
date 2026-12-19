// Any company on the committee board (Task 11, decision 066), on the request path. With no companies set up (committeeCompanies:
// []), "Anthropic" goes through the resolver, so every read here is real: FEC's employer summary read live on 2026-12-19
// (tests/fixtures/fec/by-employer-anthropic-2026-page1.json) and the recorded committee money (tests/unit/money/recorded.ts). The
// model, the panel model and Autofix throw if anything calls them. Reads are counted per source function and per HTTP page.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { spendDaily } from "@/lib/db/schema";
import { ask, type AskDeps } from "@/lib/ask/run";
import type { AskBody } from "@/lib/ask/body";
import { committeeMoney, type CommitteeMoneyQuery } from "@/lib/money/committee-money";
import { findEmployerSpellings, MAX_TICKED, type Spellings } from "@/lib/money/resolver";
import { readCommitteeBoard } from "@/lib/share/saved-board";
import { easternDay } from "@/lib/eastern-day";
import { LIVE_BOARDS_PER_HOUR, takeLiveBoard } from "@/lib/limits/live-boards";
import { resetHttpState } from "@/lib/sources/http";
import type { StreamEvent } from "@/lib/stream/events";
import { recorded } from "@/lib/share/log";
import type { SavedBoard } from "@/lib/share/saved-board";
import { byClientName, deps, FOUR, fx, json } from "../money/recorded";

const pages = vi.hoisted(() => ({ fec: 0, lda: 0 } as Record<string, number>));
vi.mock("@/lib/sources/http", async (load) => {
  const real = await load<typeof import("@/lib/sources/http")>();
  return { ...real, getJson: (source: string, ...rest: [URL, RequestInit, object?]) => { pages[source] = (pages[source] ?? 0) + 1; return real.getJson(source as "fec", ...rest); } };
});

const QUESTION = "Which Senate Banking members appear in Anthropic's money records?";
const T = new Date("2026-12-18T15:05:00Z");
const BANNED = ["received money", "donated by", "influence", "lobbied for", "lobbied against", "on behalf of the hearing", "bought", "paid off", "owned by", "controls"];
const SUMMARY = fx("fec/by-employer-anthropic-2026-page1.json");
const AGGREGATE_TOTALS = (JSON.parse(SUMMARY) as { results: { total: number }[] }).results.map((r) => r.total);

let calls = { employers: 0, money: 0, evidence: 0 };
const queries: CommitteeMoneyQuery[] = [];
type Found = (company: string) => Promise<Spellings>;
const realSummary: Found = (company) => findEmployerSpellings(company, { fetchImpl: (async () => json(SUMMARY)) as unknown as typeof fetch, cycle: 2026, maxPages: 1 });
const reads = (employers: Found = realSummary): AskDeps["committeeReads"] => ({
  money: async (q, signal) => { calls.money += 1; queries.push(q); resetHttpState(); return committeeMoney({ ...q, since: "2025-01-01" }, deps({ ...FOUR, lobbyistsOnClientForms: byClientName }), signal); },
  evidence: async () => { calls.evidence += 1; throw new Error("a company with no PAC set up reads no PAC evidence"); },
  employers: async (company) => { calls.employers += 1; return employers(company); },
});

let db: Db;
let n = 0;
const guest = () => `5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b${String(++n).padStart(4, "0")}`;
beforeAll(() => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
});
beforeEach(async () => {
  resetHttpState();
  db = await createTestDb();
  calls = { employers: 0, money: 0, evidence: 0 };
  queries.length = 0;
  pages.fec = 0;
  pages.lda = 0;
}, 60_000);

const throwing = () => { throw new Error("no model call may be made on the committee board path"); };
type Opts = { at?: Date; employers?: Found; fallbackBoard?: AskDeps["fallbackBoard"] };
const depsFor = (who: string, o: Opts = {}): AskDeps => ({
  db, who: { kind: "guest", id: who }, session: throwing, panelSession: throwing, repair: throwing, signal: new AbortController().signal,
  committeeReads: reads(o.employers), committeeCompanies: [], now: () => o.at ?? T, ...(o.fallbackBoard ? { fallbackBoard: o.fallbackBoard } : {}),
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
const resolve = (who: string, o?: Opts, question = QUESTION) => run({ kind: "first_answer", person: "reporter", question }, depsFor(who, o));
const choose = (who: string, investigationId: string | undefined, employers: string[], o?: Opts) =>
  run({ kind: "first_answer", person: "reporter", question: QUESTION, ...(investigationId ? { investigationId } : {}), employers }, depsFor(who, o));
const pressed = (who: string, investigationId: string, o?: Opts) => run({ kind: "panel", person: "reporter", investigationId, nodeId: "committee:SSBK" }, depsFor(who, o));

const employersOf = (es: StreamEvent[]) => es.find((e): e is Extract<StreamEvent, { type: "committee_employers" }> => e.type === "committee_employers");
const panelText = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" && e.target === "panel" ? [e.text] : [])).join("\n");
const boardOf = (es: StreamEvent[]) => {
  const t = es.find((e) => e.type === "statements" && e.text.startsWith("committee_board = CommitteeBoard("));
  return t?.type === "statements" ? readCommitteeBoard(t.text) : null;
};
/** One app-written line in its own panel (a TextBlock, its Panel), then done: nothing else. */
const isPlain = (es: StreamEvent[], words: RegExp) => es.length === 3 && es[0]?.type === "statements" && words.test(es[0].text) && es[1]?.type === "statements" && es[2]?.type === "done";
const replies = async (who: string) => (await db.select().from(spendDaily).where(and(eq(spendDaily.day, easternDay(T)), eq(spendDaily.who, `guest:${who}`))))[0]?.replies ?? 0;
const fillHour = async (already = 0) => { for (let i = already; i < LIVE_BOARDS_PER_HOUR; i++) expect(await takeLiveBoard(db, T)).toBe(true); };
const slotsLeft = async () => { let k = 0; while (await takeLiveBoard(db, T)) k += 1; return k; };

describe("a company not set up: the resolver step", { timeout: 60_000 }, () => {
  it("reads FEC's employer summary once, sends the spellings for the person to tick, and builds no board until they pick", async () => {
    const { id, es } = await resolve(guest());
    expect(id).not.toBeNull();
    expect(calls).toEqual({ employers: 1, money: 0, evidence: 0 });
    expect(es.map((e) => e.type)).toEqual(["committee_employers", "done"]);
    expect(employersOf(es)).toEqual({
      type: "committee_employers", committeeCode: "SSBK", company: "Anthropic", confirmed: null,
      found: { status: "found", cycle: 2026, partial: { read: 100, of: 712 }, spellings: [
        { spelling: "ANTHROPIC", giftCount: 1725, ticked: true },
        { spelling: "ANTHROPIC PBC", giftCount: 135, ticked: false }, // not the typed name, not its family: the person decides
        { spelling: "ANTHROPIC, PBC", giftCount: 54, ticked: false },
      ] },
    });
    expect(panelText(es)).toBe(""); // no board, no map
  });

  it("FEC not answering: says could not check (retry is a new press), never none and never a board", async () => {
    const { es } = await resolve(guest(), { employers: async () => ({ status: "could_not_check", reason: "timeout" }) });
    expect(employersOf(es)?.found).toEqual({ status: "could_not_check" });
    expect(JSON.stringify(es)).not.toMatch(/no records found/i);
    expect(calls.money).toBe(0);
  });

  it("FEC answering with nothing: none, said as such; no board", async () => {
    const { es } = await resolve(guest(), { employers: async () => ({ status: "none", fetchedAt: T.toISOString() }) });
    expect(employersOf(es)?.found).toEqual({ status: "none", cycle: 2026 });
    expect(calls.money).toBe(0);
  });

  it("an unknown committee and an unreadable company phrase are each one plain line: nothing read, no investigation", async () => {
    const a = await resolve(guest(), {}, "Which Senate Bank members appear in Ravelry's money records?");
    expect(a.id).toBeNull();
    expect(isPlain(a.es, /I do not have records set up for that committee/)).toBe(true);
    const b = await resolve(guest(), {}, "Which Senate Banking members appear in !!!'s money records?");
    expect(b.id).toBeNull();
    expect(isPlain(b.es, /could not read a company name/)).toBe(true);
    expect(calls).toEqual({ employers: 0, money: 0, evidence: 0 });
  });
});

describe("the person's pick builds the board from exactly those spellings", { timeout: 60_000 }, () => {
  it("no model call; the money is read with exactly the ticked set; no PAC is read or asked; the pick is kept in the log", async () => {
    const g = guest();
    const { id } = await resolve(g);
    const { es } = await choose(g, id!, ["ANTHROPIC PBC", "ANTHROPIC"]);
    expect(queries.map((q) => q.company.employerSpellings)).toEqual([["ANTHROPIC", "ANTHROPIC PBC"]]);
    expect(queries[0]!.company.pacCommitteeId).toBeUndefined();
    expect(calls.evidence).toBe(0);
    const board = boardOf(es)!;
    expect(board.pacQuestion).toBeNull();
    expect(board.rows.every((r) => r.pac.kind === "no_pac")).toBe(true);
    expect(board.details.employersAsFiled.map((e) => e.employer)).toEqual(["ANTHROPIC", "ANTHROPIC PBC"]);
    expect(es.some((e) => e.type === "committee_confirm")).toBe(false);
    expect(employersOf(es)).toMatchObject({ confirmed: ["ANTHROPIC", "ANTHROPIC PBC"], company: "Anthropic" });
    expect(es.at(-1)?.type).toBe("done");
  });

  it("each employee figure is the sum of its own listed filings, for the ticked set only, and none is an aggregate total", async () => {
    const g = guest();
    const { id } = await resolve(g);
    const only = boardOf((await choose(g, id!, ["ANTHROPIC"])).es)!;
    const both = boardOf((await choose(g, id!, ["ANTHROPIC", "ANTHROPIC, PBC"])).es)!;
    for (const b of [only, both]) {
      for (const r of b.rows) {
        if (r.employees.kind !== "figure") continue;
        expect(r.employees.amountUsd).toBeCloseTo(r.employees.sourceRefs.reduce((s, x) => s + x.amountUsd, 0), 2);
        expect(AGGREGATE_TOTALS).not.toContain(r.employees.amountUsd);
      }
    }
    expect(only.details.employersAsFiled.map((e) => e.employer)).toEqual(["ANTHROPIC"]);
    const warner = (b: typeof only) => b.rows.find((r) => r.bioguideId === "W000805")!.employees;
    const w1 = warner(only);
    const w2 = warner(both);
    if (w1.kind !== "figure" || w2.kind !== "figure") throw new Error("expected Warner figures");
    expect(w2.rowCount).toBeGreaterThan(w1.rowCount); // ticking a spelling adds exactly its filings
  });

  it("a spelling the resolver did not list, a set over the cap, or an empty set is one plain line and reads nothing", async () => {
    const g = guest();
    const { id } = await resolve(g);
    const before = { ...calls };
    expect(isPlain((await choose(g, id!, ["ANTHROPIC", "OPENAI"])).es, /not on the list FEC gave/)).toBe(true);
    expect(isPlain((await choose(g, id!, Array.from({ length: MAX_TICKED + 1 }, (_, i) => `ANTHROPIC ${i}`))).es, new RegExp(`at most ${MAX_TICKED}`))).toBe(true);
    expect(isPlain((await choose(g, id!, [])).es, /Tick at least one spelling/)).toBe(true);
    expect(isPlain((await choose(g, undefined, ["ANTHROPIC"])).es, /Ask the question again/)).toBe(true); // no list to pick from
    expect(calls).toEqual(before);
  });

  it("another visitor's investigation cannot be used to pick from (it is not theirs)", async () => {
    const owner = guest();
    const { id } = await resolve(owner);
    expect((await ask({ kind: "first_answer", person: "reporter", question: QUESTION, investigationId: id!, employers: ["ANTHROPIC"] }, depsFor(guest()))).status).toBe("not_found");
  });

  it("a press on the committee box builds the board again from the picked spellings; before a pick there is no box to press", async () => {
    const g = guest();
    const { id } = await resolve(g);
    expect((await ask({ kind: "panel", person: "reporter", investigationId: id!, nodeId: "committee:SSBK" }, depsFor(g))).status).toBe("bad_node");
    await choose(g, id!, ["ANTHROPIC"]);
    const { es } = await pressed(g, id!);
    expect(boardOf(es)?.details.employersAsFiled.map((e) => e.employer)).toEqual(["ANTHROPIC"]);
    expect(queries).toHaveLength(1); // the same set the same day: kept, not read again
  });

  it("no string any step produces holds a banned phrase, and no event adds money from more than one channel", async () => {
    const g = guest();
    const r = await resolve(g);
    const c = await choose(g, r.id!, ["ANTHROPIC", "ANTHROPIC PBC"]);
    const text = JSON.stringify([...r.es, ...c.es]).toLowerCase();
    for (const b of BANNED) expect(text, b).not.toContain(b);
    expect(text).not.toMatch(/"(grandtotal|alltotal|combined)/i);
  });
});

describe("the resolver path's limits (decision 064 and 066)", { timeout: 120_000 }, () => {
  it("a live resolver read takes one of the hour's boards, and the board built from it uses that same one; a second set takes another", async () => {
    const g = guest();
    const { id } = await resolve(g);
    await choose(g, id!, ["ANTHROPIC"]);
    await choose(g, id!, ["ANTHROPIC", "ANTHROPIC PBC"]); // a new set is a new read
    expect(calls.money).toBe(2);
    expect(await slotsLeft()).toBe(LIVE_BOARDS_PER_HOUR - 2);
  });

  it("the spellings kept today are served with no FEC read and no slot; every press still counts one reply", async () => {
    const a = guest();
    await resolve(a);
    const fec = pages.fec;
    const b = guest();
    const { es } = await resolve(b);
    expect(employersOf(es)?.found.status).toBe("found");
    expect(calls.employers).toBe(1);
    expect(pages.fec).toBe(fec);
    expect(await replies(a)).toBe(1);
    expect(await replies(b)).toBe(1);
    expect(await slotsLeft()).toBe(LIVE_BOARDS_PER_HOUR - 1);
  });

  it("could not check is never kept: the next press reads again (and takes a slot, since it calls FEC)", async () => {
    const down: Found = async () => ({ status: "could_not_check", reason: "timeout" });
    await resolve(guest(), { employers: down });
    await resolve(guest(), { employers: down });
    expect(calls.employers).toBe(2);
    expect(await slotsLeft()).toBe(LIVE_BOARDS_PER_HOUR - 2);
  });

  it("the hour used up: the resolver step reads nothing and says so in one line; with the saved example, it says it answers a different question", async () => {
    await fillHour();
    const bare = await resolve(guest());
    expect(bare.id).toBeNull();
    expect(bare.es.map((e) => e.type)).toEqual(["limit", "done"]);
    expect(calls).toEqual({ employers: 0, money: 0, evidence: 0 });
    const later = { at: new Date(T.getTime() + 3_600_000) }; // the next hour, to make a board to stand in for the saved example
    const s = guest();
    const props = boardOf((await choose(s, (await resolve(s, later)).id!, ["ANTHROPIC"], later)).es)!;
    const saved: SavedBoard = { question: "Which Senate Banking members appear in Anthropic's money records?", savedAt: "2026-12-17T15:30:00.000Z", readLine: "Read from the FEC and lda.gov filings on 2026-12-17 at 10:30 am Eastern.", props };
    const shown = await run({ kind: "first_answer", person: "reporter", question: "Which Senate Banking members appear in Ravelry's money records?" }, depsFor(guest(), { fallbackBoard: async () => saved }));
    const note = shown.es.find((e) => e.type === "statements" && e.text.startsWith("fallback_note"));
    expect(note?.type === "statements" && note.text).toMatch(/a saved example for a different question/);
    expect(note?.type === "statements" && note.text).toMatch(/It is not a board for Senate Committee on Banking, Housing, and Urban Affairs and Ravelry/);
    expect(shown.es.at(-2)?.type).toBe("limit");
  });

  it("a pick after spellings kept today (no token) in a used-up hour is refused, with no money or evidence read", async () => {
    await resolve(guest()); // the live read: one slot, and a token for that investigation only
    const b = guest();
    const { id } = await resolve(b); // kept spellings: no slot, no token
    await fillHour(1);
    const { es } = await choose(b, id!, ["ANTHROPIC"]);
    expect(es.some((e) => e.type === "limit")).toBe(true);
    expect(boardOf(es)).toBeNull();
    expect(calls.money).toBe(0);
    expect(calls.evidence).toBe(0);
    expect(await replies(b)).toBe(1); // the resolve's reply; the refused pick's was given back
  });

  it("an unexpected failure in the resolver read gives the reply back, keeps the slot (the read started), and says so plainly", async () => {
    const g = guest();
    const broken: Found = async () => { throw new Error("not a source result"); };
    const { id, es } = await resolve(g, { employers: broken });
    expect(id).toBeNull();
    expect(es.map((e) => e.type)).toEqual(["error", "done"]);
    expect(await replies(g)).toBe(0);
    expect(await slotsLeft()).toBe(LIVE_BOARDS_PER_HOUR - 1);
  });
});

describe("a pick for a different company than the list was made for", { timeout: 60_000 }, () => {
  it("is refused with one plain line, nothing read", async () => {
    const g = guest();
    const { id } = await resolve(g);
    const other = await run({ kind: "first_answer", person: "reporter", question: "Which Senate Banking members appear in Ravelry's money records?", investigationId: id!, employers: ["ANTHROPIC"] }, depsFor(g));
    expect(isPlain(other.es, /listed for Anthropic, not Ravelry/)).toBe(true);
    expect(calls.money).toBe(0);
  });
});
