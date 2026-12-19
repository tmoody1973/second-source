// "Show on the map" (spec 2026-12-19, Task 3): a first answer that names a bill (`bill: "s1367-119"`) is drawn by the server from
// that bill's lobbying filings, with NO model call. The model, the panel model and Autofix throw if anything calls them. The
// filings are the recorded RIAA form (and, for the cap, copies of it under test-only client ids), held in PGlite's record cache;
// the bill's card reads are faked through `billStages`, as tests/unit/api/ask-bill.test.ts fakes them for Job D.
import { readFileSync } from "node:fs";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { investigations, spendDaily } from "@/lib/db/schema";
import { ask, type AskDeps } from "@/lib/ask/run";
import type { AskBody } from "@/lib/ask/body";
import { existingNodes } from "@/lib/ask/persist";
import type { CardStages } from "@/lib/bill/load";
import type { RecordRef } from "@/lib/domain";
import { easternDay } from "@/lib/eastern-day";
import { GUEST_DAILY_REPLIES } from "@/lib/limits/config";
import { parseStatement, stringArg } from "@/lib/map/statements";
import { factRow } from "@/lib/panel/rows";
import { getRecords, putRecords, type SourceRecord } from "@/lib/records/cache";
import { readLog, recorded } from "@/lib/share/log";
import { replay } from "@/lib/share/replay";
import type { LdaFiling } from "@/lib/sources/lda";
import type { StreamEvent } from "@/lib/stream/events";
import { asRecord } from "../map/helpers";

const BANNED = ["received money", "donated by", "influence", "lobbied for", "lobbied against", "on behalf of the hearing", "bought", "paid off", "owned by", "controls"];
const RIAA_FILING = JSON.parse(readFileSync("tests/fixtures/lda/filings/00378105-c9a7-4056-9518-092b71a301a1.json", "utf8")) as LdaFiling;
const RIAA = asRecord(RIAA_FILING);
const BILL_RECORD: SourceRecord = {
  ref: "congress:119-s-1367", source: "congress", nativeId: "119-s-1367", url: "https://www.congress.gov/bill/119th-congress/senate-bill/1367",
  fetchedAt: "2026-12-14T00:00:00.000Z",
  payload: { congress: 119, type: "S", number: "1367", title: "NO FAKES Act of 2025", sponsors: [], cosponsors: [], committees: [], actions: [], latestAction: null },
};
const BILL_OK = { status: "ok", bill: BILL_RECORD.payload, fetchedAt: "2026-12-17T00:00:00.000Z" } as const;
const QUESTION = "Who lobbied on the NO FAKES Act (S. 1367)?";
const ASK: AskBody = { kind: "first_answer", person: "reporter", question: QUESTION, bill: "s1367-119" };
const NOW = new Date("2026-12-19T15:00:00.000Z");
const DAY = easternDay(NOW);
/** Each guest on a network of its own, so one test's count never lands on another's row. */
const netOf = (who: string) => `net:${who.replace(/-/g, "").slice(-16)}`;

// Test records only (never shown in the app): the RIAA form copied under 16 more client ids, each its own one-word name, so the
// filings name more organizations than MAP_ORG_CAP (14).
const WORDS = ["ALPHA", "BRAVO", "CHARLIE", "DELTA", "ECHO", "FOXTROT", "GOLF", "HOTEL", "INDIA", "JULIET", "KILO", "LIMA", "MIKE", "NOVEMBER", "OSCAR", "PAPA"];
const COPIES = WORDS.map((w, i) => asRecord({ ...RIAA_FILING, filing_uuid: `00378105-c9a7-4056-9518-${String(i + 1).padStart(12, "0")}`, client: { ...RIAA_FILING.client, id: 900_000 + i, name: `${w} TESTRECORD` } } as LdaFiling));

let db: Db;
let n = 0;
const guest = () => `5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b${String(++n).padStart(4, "0")}`;
beforeAll(async () => {
  db = await createTestDb();
  await putRecords(db, [RIAA, BILL_RECORD, ...COPIES]);
}, 240_000);

const rowOf = (r: SourceRecord) => factRow(r.payload as LdaFiling, r.ref as RecordRef);
const counted = (records: readonly SourceRecord[]) => ({ status: "ok", rows: records.map(rowOf), searched: ['"S. 1367"'] }) as const;
type Stages = { calls: number; fn: (nodeId: string) => CardStages };
/** The card's reads, counting each time the run asks for them. */
const stagesOf = (s: Partial<CardStages> & { lobbying: CardStages["lobbying"] }, bill: CardStages["bill"] = Promise.resolve(BILL_OK as never)): Stages => {
  const out: Stages = { calls: 0, fn: () => (out.calls++, { bill, ...s }) };
  return out;
};
const filed = (records: readonly SourceRecord[]) => {
  const l = Promise.resolve(counted(records) as never);
  return stagesOf({ lobbying: l, uncapped: l });
};
let modelCalls = 0; // the model's fallback path also draws from the filings when the session throws: every call is counted
const throwing = () => { modelCalls++; throw new Error("no model call may be made on the bill map path"); };
const depsFor = (who: string, stages: Stages, o: Partial<AskDeps> = {}): AskDeps => ({
  db, who: { kind: "guest", id: who, network: netOf(who) }, session: throwing, panelSession: throwing, repair: throwing, signal: new AbortController().signal, billStages: stages.fn, now: () => NOW, ...o,
});

/** As the handler runs it (lib/ask/handler.ts): saved in the investigation's log as it ends, unless the start says not to. */
async function run(body: AskBody, d: AskDeps): Promise<{ id: string | null; es: StreamEvent[] }> {
  const before = modelCalls;
  const start = await ask(body, d);
  if (start.status !== "ok") throw new Error(start.status);
  const id = start.investigationId;
  const es: StreamEvent[] = [];
  const events = id === null || start.record === false ? start.events : recorded(start.events, db, { investigationId: id, kind: "first", nodeId: null, person: body.person });
  for await (const e of events) es.push(e);
  expect(modelCalls - before, "model, panel model or Autofix called").toBe(0);
  return { id, es };
}

const mapTexts = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" && e.target === "map" ? [e.text] : []));
const nodeIds = (es: StreamEvent[]) => mapTexts(es).flatMap((t) => { const p = parseStatement(t); const id = p?.component === "MapNode" ? stringArg(p.args[0]) : null; return id === null ? [] : [id]; });
const solidRefs = (es: StreamEvent[]) => mapTexts(es).flatMap((t) => { const m = /^\w+ = MapLink\("[^"]+", "[^"]+", "[a-z_]+", "([^"]*)", "ground_truth"/.exec(t); return m ? [m[1] as RecordRef] : []; });
const mapRows = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "activity" && e.step === "records_map" ? [e] : []));
const cards = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" && e.text.startsWith("bill_card = ") ? [e.text] : []));
const row = async (who: string) => (await db.select().from(spendDaily).where(and(eq(spendDaily.day, DAY), eq(spendDaily.who, who))))[0];

describe("a first answer that names a bill: the map from its filings, no model", { timeout: 60_000 }, () => {
  it("draws boxes and lines from the filings with no model call", async () => {
    const { id, es } = await run(ASK, depsFor(guest(), filed([RIAA])));
    expect(id).not.toBeNull();
    expect(es.some((e) => e.type === "error" || e.type === "model_paused")).toBe(false);
    expect(nodeIds(es)).toContain("client:155665");
    expect(nodeIds(es)).toContain("bill:s1367-119");
    for (const e of es) if (e.type === "statements") expect(e.by).toBe("app");
    const refs = solidRefs(es);
    expect(refs.length).toBeGreaterThan(0);
    const records = await getRecords(db, refs);
    for (const ref of refs) {
      expect(ref.startsWith("lda:")).toBe(true);
      expect(records.get(ref)?.url).toMatch(/^https:\/\/lda\.(senate\.)?gov\//);
    }
    expect(mapRows(es).at(-1)).toMatchObject({ state: "done", count: nodeIds(es).length });
    expect(mapRows(es)[0]?.detail).toBe("No model asked on this map"); // a phrase: live-status adds ": the map will be drawn…"
    expect(es.at(-1)?.type).toBe("done");
  });

  it("counts one reply and no model cents", async () => {
    const g = guest();
    await run(ASK, depsFor(g, filed([RIAA])));
    expect(await row(`guest:${g}`)).toMatchObject({ replies: 1, cents: 0 });
    expect(await row(netOf(g))).toMatchObject({ replies: 1, cents: 0 });
    expect((await row("guest:*"))?.cents ?? 0).toBe(0);
    expect(await row("board:*")).toBeUndefined(); // the board's app-wide row is not touched
  });

  it("a count that found no filings says no records found and draws nothing", async () => {
    const { es } = await run(ASK, depsFor(guest(), filed([])));
    expect(mapTexts(es)).toEqual([]);
    expect(es.some((e) => e.type === "records_map" || e.type === "ranked")).toBe(false);
    expect(mapRows(es).at(-1)).toMatchObject({ state: "none" });
    expect(es.at(-1)?.type).toBe("done");
  });

  it("a busy, late or partial count says could not check, never no records, and draws no chart", async () => {
    const busy = { status: "not_counted", reason: "rate_limited", retryAfterSec: 60 } as never;
    const partial = { status: "not_counted", reason: "partial" } as never;
    const late = { status: "not_counted", reason: "late" } as never;
    const cases: [string, Stages, Partial<AskDeps>][] = [
      ["busy", stagesOf({ lobbying: Promise.resolve(busy), uncapped: Promise.resolve(busy) }), {}],
      ["partial", stagesOf({ lobbying: Promise.resolve(partial), uncapped: Promise.resolve(partial) }), {}],
      ["late", stagesOf({ lobbying: Promise.resolve(late), uncapped: new Promise(() => {}) }), { recordsWaitMs: 100 }],
    ];
    for (const [name, stages, over] of cases) {
      const { es } = await run(ASK, depsFor(guest(), stages, over));
      expect(mapTexts(es), name).toEqual([]);
      expect(es.some((e) => e.type === "records_map" || e.type === "ranked" || e.type === "no_records"), name).toBe(false);
      expect(mapRows(es).map((r) => r.state), name).not.toContain("none");
      expect(mapRows(es).at(-1), name).toMatchObject({ state: "could_not_check" });
      expect(cards(es).at(-1), name).toMatch(/notCounted: "/); // the card says not counted: no bars of quarters
      expect(es.at(-1)?.type, name).toBe("done");
    }
  });

  it("gives the reply back when nothing could be started", async () => {
    const g = guest();
    const stages = stagesOf({ lobbying: Promise.resolve(counted([RIAA]) as never) }, Promise.resolve({ status: "could_not_check" } as never));
    const { id, es } = await run(ASK, depsFor(g, stages));
    expect(id).toBeNull();
    expect(es.filter((e) => e.type !== "done")).toEqual([{ type: "could_not_check", source: "congress" }]);
    expect(await row(`guest:${g}`)).toMatchObject({ replies: 0 });
    expect(await row(netOf(g))).toMatchObject({ replies: 0 });
  });

  it("refuses a forged or out-of-range bill with a plain line and charges nothing", async () => {
    const g = guest();
    const lines: Record<string, string> = {
      "zz5-119": "That is not a bill the app can open.",
      "s0-119": "That bill number cannot be opened here.",
      "s99999999999999999999-119": "That bill number cannot be opened here.",
      "s1367-116": "Only bills of the 117th to the 119th Congress can be drawn here.",
      "s1367-120": "Only bills of the 117th to the 119th Congress can be drawn here.",
    };
    for (const [bill, want] of Object.entries(lines)) {
      const stages = filed([RIAA]);
      const { id, es } = await run({ ...ASK, bill }, depsFor(g, stages));
      expect(id, bill).toBeNull();
      expect(es.map((e) => e.type), bill).toEqual(["error", "done"]);
      const line = es[0]?.type === "error" ? es[0].message : "";
      expect(line, bill).toBe(want);
      expect(stages.calls, bill).toBe(0);
    }
    expect(await row(`guest:${g}`)).toBeUndefined();
  });

  it("a person at their allowance gets the limit notice and nothing is drawn", async () => {
    const g = guest();
    await db.insert(spendDaily).values({ day: DAY, who: `guest:${g}`, cents: 0, replies: GUEST_DAILY_REPLIES });
    const stages = filed([RIAA]);
    const { id, es } = await run(ASK, depsFor(g, stages));
    expect(id).toBeNull();
    expect(es.map((e) => e.type)).toEqual(["limit", "done"]);
    expect(es[0]).toMatchObject({ type: "limit", reason: "person_cap" });
    expect(stages.calls).toBe(0);
  });

  it("saves the investigation; reopening it replays with no source calls", async () => {
    const g = guest();
    const stages = filed([RIAA]);
    const { id, es } = await run(ASK, depsFor(g, stages));
    expect(stages.calls).toBe(1);
    expect([...((await existingNodes(db, `guest:${g}`, id!)) ?? [])].sort()).toEqual([...nodeIds(es)].sort());
    const log = await readLog(db, `guest:${g}`, id!);
    expect(log?.question).toBe(QUESTION);
    const state = replay(log!.segments);
    expect(state.code.filter((c) => c.target === "map").map((c) => c.text)).toEqual(mapTexts(es));
    expect(stages.calls).toBe(1); // reading the log back read nothing
  });

  it("shown N of M when the filings name more firms than the cap", async () => {
    const { es } = await run(ASK, depsFor(guest(), filed([RIAA, ...COPIES])));
    const ranked = es.find((e) => e.type === "ranked");
    expect(ranked).toMatchObject({ type: "ranked", shown: 14, of: 14, others: 3 });
    expect(es.find((e) => e.type === "records_map")).toMatchObject({ notDrawn: 3 });
    expect(nodeIds(es).filter((x) => x.startsWith("client:"))).toHaveLength(14);
    expect(ranked).not.toHaveProperty("partial"); // a complete count: the line is unchanged
  });

  it("no text the run sends contains a banned phrase", async () => {
    const texts = [
      (await run(ASK, depsFor(guest(), filed([RIAA, ...COPIES])))).es,
      (await run(ASK, depsFor(guest(), filed([])))).es,
      (await run(ASK, depsFor(guest(), stagesOf({ lobbying: Promise.resolve({ status: "not_counted", reason: "late" } as never), uncapped: new Promise(() => {}) }), { recordsWaitMs: 50 }))).es,
      (await run({ ...ASK, bill: "s1367-120" }, depsFor(guest(), filed([])))).es,
    ];
    const text = JSON.stringify(texts).toLowerCase();
    for (const b of BANNED) expect(text).not.toContain(b);
  });
});

describe("fix round 1: honest states, refusals and order", { timeout: 60_000 }, () => {
  const busyRead = (records: readonly SourceRecord[]) => {
    const l = Promise.resolve({ ...counted(records), busy: { unanswered: 1 } } as never);
    return stagesOf({ lobbying: l, uncapped: l });
  };
  const investigationsOf = async (g: string) => (await db.select().from(investigations).where(eq(investigations.owner, `guest:${g}`))).length;

  it("lda.gov busy and nothing read: could not check, never no records found (rule 5)", async () => {
    const { es } = await run(ASK, depsFor(guest(), busyRead([])));
    expect(mapTexts(es)).toEqual([]);
    expect(mapRows(es).map((r) => r.state)).not.toContain("none");
    expect(mapRows(es).at(-1)).toMatchObject({ state: "could_not_check", cause: "server_error" });
    expect(es.some((e) => e.type === "no_records")).toBe(false);
  });

  it("lda.gov busy with some filings read: the map is drawn and its ranked line is marked partial", async () => {
    const { es } = await run(ASK, depsFor(guest(), busyRead([RIAA])));
    expect(nodeIds(es)).toContain("client:155665");
    expect(es.find((e) => e.type === "ranked")).toMatchObject({ type: "ranked", shown: 1, of: 1, partial: true });
  });

  // Final review: a source that answered "no such bill" is a result, so the reply stays counted. A refund here let a script send
  // distinct made-up bill ids for free Congress.gov reads on the app's one key, the caps never filling.
  it("a bill Congress.gov does not have: one reply is counted and no records found is said for congress", async () => {
    const g = guest();
    const { id, es } = await run(ASK, depsFor(g, stagesOf({ lobbying: Promise.resolve(counted([]) as never) }, Promise.resolve({ status: "none" } as never))));
    expect(id).toBeNull();
    expect(es.filter((e) => e.type !== "done")).toEqual([{ type: "no_records", source: "congress" }]);
    expect(await row(`guest:${g}`)).toMatchObject({ replies: 1, cents: 0 });
    expect(await row(netOf(g))).toMatchObject({ replies: 1, cents: 0 });
    expect(await investigationsOf(g)).toBe(0);
  });

  it("made-up bill ids fill the person's allowance at 30, then are refused with no further Congress.gov read", async () => {
    const g = guest();
    const reads = stagesOf({ lobbying: Promise.resolve(counted([]) as never) }, Promise.resolve({ status: "none" } as never));
    for (let i = 1; i <= GUEST_DAILY_REPLIES; i++) {
      const { es } = await run({ ...ASK, bill: `s${99000 + i}-119` }, depsFor(g, reads));
      expect(es[0], `id ${i}`).toEqual({ type: "no_records", source: "congress" });
    }
    expect(reads.calls).toBe(GUEST_DAILY_REPLIES);
    expect(await row(`guest:${g}`)).toMatchObject({ replies: GUEST_DAILY_REPLIES });
    expect(await row(netOf(g))).toMatchObject({ replies: GUEST_DAILY_REPLIES });
    const { es } = await run({ ...ASK, bill: `s${99000 + GUEST_DAILY_REPLIES + 1}-119` }, depsFor(g, reads));
    expect(es.map((e) => e.type)).toEqual(["limit", "done"]);
    expect(es[0]).toMatchObject({ reason: "person_cap" });
    expect(reads.calls).toBe(GUEST_DAILY_REPLIES); // refused before any read
  });

  it("a bill read that throws: the reply is given back, a plain error, and no investigation is made", async () => {
    const g = guest();
    const { id, es } = await run(ASK, depsFor(g, stagesOf({ lobbying: Promise.resolve(counted([]) as never) }, Promise.reject(new Error("congress gone")))));
    expect(id).toBeNull();
    expect(es.filter((e) => e.type !== "done")).toEqual([{ type: "error", message: "The answer could not be completed. Try again." }]);
    expect(await row(`guest:${g}`)).toMatchObject({ replies: 0 });
    expect(await investigationsOf(g)).toBe(0);
  });

  it("no card reads at all (billStages gives null): the reply is given back and a plain error", async () => {
    const g = guest();
    const { id, es } = await run(ASK, { ...depsFor(g, filed([])), billStages: () => null });
    expect(id).toBeNull();
    expect(es.filter((e) => e.type !== "done")).toEqual([{ type: "error", message: "The answer could not be completed. Try again." }]);
    expect(await row(`guest:${g}`)).toMatchObject({ replies: 0 });
    expect(await investigationsOf(g)).toBe(0);
  });

  it("a bill into an investigation already open: its owner is checked first, and boxes already drawn are not drawn twice", async () => {
    const g = guest();
    const firstRun = await run(ASK, depsFor(g, filed([RIAA])));
    const again = await run({ ...ASK, investigationId: firstRun.id! }, depsFor(g, filed([RIAA])));
    expect(again.id).toBe(firstRun.id);
    expect(nodeIds(again.es).filter((x) => nodeIds(firstRun.es).includes(x))).toEqual([]);
    const stranger = guest();
    const stages = filed([RIAA]);
    expect(await ask({ ...ASK, investigationId: firstRun.id! }, depsFor(stranger, stages))).toEqual({ status: "not_found" });
    expect(stages.calls).toBe(0);
    expect(await row(`guest:${stranger}`)).toBeUndefined();
  });

  it("a bill press whose question reads like a committee board question goes to the bill, never the board", async () => {
    let boardReads = 0;
    const reads: AskDeps["committeeReads"] = {
      money: async () => { boardReads++; throw new Error("the board may not read"); },
      evidence: async () => { boardReads++; throw new Error("the board may not read"); },
      employers: async () => { boardReads++; throw new Error("the board may not read"); },
    };
    const question = "Which Senate Banking members appear in Anthropic's money records?";
    const { id, es } = await run({ ...ASK, question }, depsFor(guest(), filed([RIAA]), { committeeReads: reads }));
    expect(id).not.toBeNull();
    expect(boardReads).toBe(0);
    expect(nodeIds(es)).toContain("client:155665");
    expect(es.some((e) => e.type === "committee_confirm" || e.type === "limit")).toBe(false);
  });
});
