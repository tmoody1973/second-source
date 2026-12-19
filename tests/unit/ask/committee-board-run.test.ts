// The committee board's request path (Task 8, decision 063): a committee-and-company question, or a press on the committee box,
// answered by the server from records with NO model call, on the same NDJSON events a first answer sends. The reads are the real
// committeeMoney and pacEvidence over the recordings (tests/unit/money/recorded.ts); the model, the panel model and Autofix
// throw if anything calls them. PGlite with the real migrations holds the investigation and its saved map.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { ask, type AskDeps } from "@/lib/ask/run";
import type { AskBody } from "@/lib/ask/body";
import { createInvestigation, existingNodes, persistMap } from "@/lib/ask/persist";
import { committeeMoney, type CommitteeMoney, type CommitteeMoneyQuery } from "@/lib/money/committee-money";
import { parseStatement, stringArg } from "@/lib/map/statements";
import { resetHttpState } from "@/lib/sources/http";
import type { StreamEvent } from "@/lib/stream/events";
import { recorded } from "@/lib/share/log";
import { MAX_SHARE_BYTES } from "@/lib/share/store";
import { deps, FOUR, recordedEvidence, STATES } from "../money/recorded";

const QUESTION = "Which Senate Banking members appear in Anthropic's money records?";
const PAC = "fec_committee:C00946111";
const BANNED = ["received money", "donated by", "influence", "lobbied for", "lobbied against", "on behalf of the hearing", "bought", "paid off", "owned by", "controls"];

let db: Db;
let n = 0;
const guest = () => `7c2e1d40-3b5a-4f6e-8d9c-0a1b2c3d${String(++n).padStart(4, "0")}`;
beforeAll(async () => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
  resetHttpState();
  db = await createTestDb();
}, 240_000);

const queries: CommitteeMoneyQuery[] = [];
/** The recorded reads, given the query the runner asks; `since` held to the recordings' period. */
const recordedReads = (over: Parameters<typeof deps>[0] = {}, tweak: (m: CommitteeMoney) => CommitteeMoney = (m) => m): AskDeps["committeeReads"] => ({
  money: async (q) => {
    queries.push(q);
    resetHttpState(); // each read is a fresh minute for the shared limiter, as in the money tests
    return tweak(await committeeMoney({ ...q, since: "2025-01-01" }, deps({ ...FOUR, ...over })));
  },
  evidence: (co) => recordedEvidence(co),
});
const throwing = () => { throw new Error("no model call may be made on the committee board path"); };
/** Each request on a day of its own, so the board cache (decision 064) never answers here and every request reads, as these
 *  request-path tests expect; tests/unit/ask/board-limits.test.ts tests the cache and the limits. */
let days = 0;
const ownDay = () => { const at = new Date(Date.UTC(2026, 0, 1, 15) + days++ * 86_400_000); return () => at; };
const depsFor = (who: string, o: { reads?: AskDeps["committeeReads"]; signal?: AbortSignal } = {}): AskDeps => ({
  db, who: { kind: "guest", id: who }, session: throwing, panelSession: throwing, repair: throwing, signal: o.signal ?? new AbortController().signal, committeeReads: o.reads ?? recordedReads(), now: ownDay(),
});

/** As the handler runs it (lib/ask/handler.ts): what the browser is sent is saved in the investigation's log as it ends. */
async function run(body: AskBody, d: AskDeps): Promise<{ id: string | null; es: StreamEvent[] }> {
  const start = await ask(body, d);
  if (start.status !== "ok") throw new Error(start.status);
  const id = start.investigationId ?? body.investigationId ?? null;
  const row = { investigationId: id!, kind: body.kind === "first_answer" ? ("first" as const) : ("panel" as const), nodeId: body.nodeId ?? null, person: body.person };
  const es: StreamEvent[] = [];
  for await (const e of id === null ? start.events : recorded(start.events, db, row)) es.push(e);
  return { id: start.investigationId, es };
}
const first = (who: string, o?: Parameters<typeof depsFor>[1], question = QUESTION, person: AskBody["person"] = "reporter") =>
  run({ kind: "first_answer", person, question }, depsFor(who, o));
const pressed = (who: string, investigationId: string, pacAnswer?: "yes" | "no", o?: Parameters<typeof depsFor>[1]) =>
  run({ kind: "panel", person: "reporter", investigationId, nodeId: "committee:SSBK", ...(pacAnswer ? { pacAnswer } : {}) }, depsFor(who, o));

const mapTexts = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" && e.target === "map" ? [e.text] : []));
const panelTexts = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" && e.target === "panel" ? [e.text] : []));
const nodeIds = (es: StreamEvent[]) => mapTexts(es).flatMap((t) => { const p = parseStatement(t); const id = p?.component === "MapNode" ? stringArg(p.args[0]) : null; return id === null ? [] : [id]; });
const links = (es: StreamEvent[]) => mapTexts(es).filter((t) => parseStatement(t)?.component === "MapLink");
const answerOf = (es: StreamEvent[]) => /\banswer: "(waiting|yes|no)"/.exec(panelTexts(es).join("\n"))?.[1]; // the PAC question's own key
const confirmOf = (es: StreamEvent[]) => es.find((e) => e.type === "committee_confirm");

describe("a committee question's first answer", { timeout: 60_000 }, () => {
  it("makes no model call and sends map statements, the board, the PAC question, then done, in that order", async () => {
    const { id, es } = await first(guest());
    expect(id).not.toBeNull();
    const types = es.map((e) => (e.type === "statements" ? `${e.target}` : e.type));
    expect(types.at(-1)).toBe("done");
    expect(types.indexOf("panel")).toBeGreaterThan(types.lastIndexOf("map"));
    expect(types.indexOf("committee_confirm")).toBeGreaterThan(types.lastIndexOf("panel"));
    expect(es.some((e) => e.type === "error")).toBe(false);
    for (const e of es) if (e.type === "statements") expect(e.by).toBe("app");
    expect(panelTexts(es)[0]?.startsWith("committee_board = CommitteeBoard(")).toBe(true);
    expect(panelTexts(es)[1]).toBe(`panel = Panel(${JSON.stringify(QUESTION)}, [committee_board], "Committee")\n`);
  });

  it("reads the money with the company's candidate PAC whatever the answer, and asks the person about it (rule 3)", async () => {
    queries.length = 0;
    const { es } = await first(guest());
    expect(queries.map((q) => [q.committeeCode, q.company.pacCommitteeId])).toEqual([["SSBK", "C00946111"]]);
    expect(confirmOf(es)).toEqual({
      type: "committee_confirm", committeeCode: "SSBK", companySlug: "anthropic", answer: null,
      pac: { committeeId: "C00946111", name: expect.any(String), affiliatedCommitteeName: "ANTHROPIC PBC", grade: expect.any(String) },
    });
    // Until the person answers: waiting cells, and no PAC box or line on the map.
    expect(answerOf(es)).toBe("waiting");
    expect(nodeIds(es)).toContain("committee:SSBK");
    expect(nodeIds(es)).not.toContain(PAC);
    expect(links(es)).toEqual([]);
  });

  it("saves the server's boxes, so the committee box and member boxes can be pressed later", async () => {
    const g = guest();
    const { id, es } = await first(g);
    expect([...((await existingNodes(db, `guest:${g}`, id!)) ?? [])].sort()).toEqual([...nodeIds(es)].sort());
  });

  // A company not set up is no longer refused: it goes to the resolver (Task 11, tests/unit/ask/committee-resolve-run.test.ts).
  it("a question of the board's shape about an unknown committee is answered plainly: one statement, no investigation, no read", async () => {
    queries.length = 0;
    for (const q of ["Which Senate Bank members appear in Anthropic's money records?", "Which Senate Bank members appear in OpenAI's money records?"]) {
      const { id, es } = await first(guest(), undefined, q);
      expect(id).toBeNull();
      expect(es.map((e) => e.type)).toEqual(["statements", "statements", "done"]);
      expect(panelTexts(es)[0]).toMatch(/^t = TextBlock\("I do not have records set up for that committee\./);
      expect(mapTexts(es)).toEqual([]);
    }
    expect(queries).toEqual([]);
  });

  it("a builder that throws (the PAC answered differs from the one read) ends in a plain error, never a broken board", async () => {
    const g = guest();
    const { id } = await first(g);
    const other = recordedReads({}, (m) => ({ ...m, company: { ...m.company, pacCommitteeId: "C99999999" } }));
    const { es } = await pressed(g, id!, "yes", { reads: other });
    expect(es.filter((e) => e.type !== "done" && e.type !== "activity")).toEqual([{ type: "error", message: "The answer could not be completed. Try again." }]);
    expect(es.at(-1)?.type).toBe("done");
  });

  it("a read that fails ends in the same plain error", async () => {
    const { es } = await first(guest(), { reads: { money: async () => { throw new Error("boom"); }, evidence: recordedEvidence } });
    expect(es.map((e) => e.type)).toEqual(["activity", "activity", "error", "done"]);
    expect(es.filter((e) => e.type === "activity").map((e) => (e.type === "activity" ? e.state : null))).toEqual(["running", "could_not_check"]);
  });

  // Final review Important 2: a live read takes about 140 s, and nothing used to be sent until the whole board was built.
  it("a live read says so at once: the working view's step starts before the reads finish and ends after them", async () => {
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    let readDone = false;
    const base = recordedReads();
    const slow: AskDeps["committeeReads"] = { ...base, money: async (q, signal) => { await held; const m = await base!.money!(q, signal); readDone = true; return m; } };
    const start = await ask({ kind: "first_answer", person: "reporter", question: QUESTION }, depsFor(guest(), { reads: slow }));
    if (start.status !== "ok") throw new Error(start.status);
    const it = start.events[Symbol.asyncIterator]();
    const firstEvent = (await it.next()).value as StreamEvent;
    expect(readDone).toBe(false);
    expect(firstEvent).toEqual({ type: "activity", atMs: expect.any(Number), id: "committee_board_read", step: "get_committee_money", state: "running", source: "fec" });
    release();
    const rest: StreamEvent[] = [];
    for (let r = await it.next(); !r.done; r = await it.next()) rest.push(r.value);
    expect(rest[0]).toEqual({ type: "activity", atMs: expect.any(Number), id: "committee_board_read", step: "get_committee_money", state: "done", source: "fec" });
    expect(rest.slice(1).some((e) => e.type === "activity")).toBe(false);
  });

  it("stops when the person leaves: nothing is drawn after the abort", async () => {
    const ctrl = new AbortController();
    const start = await ask({ kind: "first_answer", person: "reporter", question: QUESTION }, depsFor(guest(), { signal: ctrl.signal }));
    if (start.status !== "ok") throw new Error(start.status);
    ctrl.abort();
    const es: StreamEvent[] = [];
    for await (const e of start.events) es.push(e);
    expect(es.filter((e) => e.type === "statements")).toEqual([]);
  });

  it("says on the map when members are held back because a channel could not be read", async () => {
    const { es } = await first(guest(), { reads: recordedReads(STATES.employeesUnread) });
    const note = es.find((e) => e.type === "committee_map");
    expect(note).toEqual({ type: "committee_map", heldBack: expect.any(Number) });
    expect((note as { heldBack: number }).heldBack).toBeGreaterThan(0);
    const clean = await first(guest());
    expect(clean.es.some((e) => e.type === "committee_map")).toBe(false);
  });
});

describe("the PAC answer and the committee box", { timeout: 60_000 }, () => {
  it("after yes: the board shows the PAC, the map gains the PAC box and its solid lines, and the answer is recorded", async () => {
    const g = guest();
    const { id } = await first(g);
    const { es } = await pressed(g, id!, "yes");
    expect(es.some((e) => e.type === "error")).toBe(false);
    expect(answerOf(es)).toBe("yes");
    expect(nodeIds(es)).toContain(PAC);
    expect(links(es).length).toBeGreaterThan(0);
    for (const l of links(es)) expect(l).toContain('"ground_truth"');
    expect(confirmOf(es)).toMatchObject({ answer: "yes" });
    expect(panelTexts(es)[1]).toBe('panel = Panel("Senate Committee on Banking, Housing, and Urban Affairs", [committee_board], "Committee")\n');
    expect(await existingNodes(db, `guest:${g}`, id!)).toContain(PAC);
  });

  it("the first answer saved wins: a later no after yes still builds the yes board and map", async () => {
    const g = guest();
    const { id } = await first(g);
    await pressed(g, id!, "yes");
    const later = await pressed(g, id!, "no");
    expect(answerOf(later.es)).toBe("yes");
    // The PAC box drawn by the yes stays on the saved map (boxes already there are not sent again); nothing is taken off it.
    expect(await existingNodes(db, `guest:${g}`, id!)).toContain(PAC);
    expect(later.es.some((e) => e.type === "error")).toBe(false);
    expect(confirmOf(later.es)).toMatchObject({ answer: "yes" });
    expect(confirmOf((await pressed(g, id!)).es)).toMatchObject({ answer: "yes" }); // a press with no answer uses the saved one
  });

  it("the first answer saved wins: a later yes after no still builds the no board, with no PAC box", async () => {
    const g = guest();
    const { id } = await first(g);
    await pressed(g, id!, "no");
    const later = await pressed(g, id!, "yes");
    expect(answerOf(later.es)).toBe("no");
    expect(nodeIds(later.es)).not.toContain(PAC);
    expect(await existingNodes(db, `guest:${g}`, id!)).not.toContain(PAC);
    expect(links(later.es)).toEqual([]);
    expect(confirmOf(later.es)).toMatchObject({ answer: "no" });
  });

  it("after no: not-confirmed cells, and no PAC box or line", async () => {
    const g = guest();
    const { id } = await first(g);
    const { es } = await pressed(g, id!, "no");
    expect(answerOf(es)).toBe("no");
    expect(nodeIds(es)).not.toContain(PAC);
    expect(links(es)).toEqual([]);
    expect(confirmOf(es)).toMatchObject({ answer: "no" });
  });

  it("a press with no answer asks again; a box not on the map is refused; another investigation's question gets the plain answer", async () => {
    const g = guest();
    const { id } = await first(g);
    expect(confirmOf((await pressed(g, id!)).es)).toMatchObject({ answer: null });
    expect((await ask({ kind: "panel", person: "reporter", investigationId: id!, nodeId: "committee:SSFI" }, depsFor(g))).status).toBe("bad_node");
    const other = await createInvestigation(db, `guest:${g}`, { title: "t", startQuestion: "Who lobbied on S. 1367?", personSetting: "reporter" });
    await persistMap(db, other, [{ id: "committee:SSBK", kind: "committee", label: "A committee", tier: "tentative" }], []);
    queries.length = 0;
    const plain = await pressed(g, other);
    expect(panelTexts(plain.es)[0]).toMatch(/^t = TextBlock\("This map was not started as a committee board question\./);
    expect(panelTexts(plain.es)[0]).not.toContain("records set up");
    expect(queries).toEqual([]);
  });

  it("a member box's panel says where its records are, with nothing read and no model call", async () => {
    const g = guest();
    const { id, es } = await first(g);
    const member = nodeIds(es).find((n) => n.startsWith("member:"))!;
    queries.length = 0;
    const r = await run({ kind: "panel", person: "reporter", investigationId: id!, nodeId: member }, depsFor(g));
    expect(r.es.map((e) => e.type)).toEqual(["statements", "statements", "done"]);
    expect(panelTexts(r.es)[0]).toContain("their row of the committee board");
    expect(queries).toEqual([]);
    expect((await ask({ kind: "panel", person: "reporter", investigationId: id!, nodeId: "member:Z999999" }, depsFor(g))).status).toBe("bad_node");
  });

  it("a member box on a map that is not a committee board points to no board: a plain line true on any map, nothing read", async () => {
    const g = guest();
    const other = await createInvestigation(db, `guest:${g}`, { title: "t", startQuestion: "Who lobbied on S. 1367?", personSetting: "reporter" });
    await persistMap(db, other, [{ id: "member:W000805", kind: "member", label: "Mark R. Warner", tier: "tentative" }], []);
    queries.length = 0;
    const r = await run({ kind: "panel", person: "reporter", investigationId: other, nodeId: "member:W000805" }, depsFor(g));
    expect(r.es.map((e) => e.type)).toEqual(["statements", "statements", "done"]);
    const words = panelTexts(r.es).join("");
    expect(words).not.toMatch(/gifts on file|their row|committee box/);
    expect(words).toContain("This map was not started as a committee board question.");
    expect(queries).toEqual([]);
  });

  it("no string any answer produces holds a banned phrase, in either wording", async () => {
    const g = guest();
    for (const person of ["reporter", "everyone"] as const) {
      const { id, es } = await first(g, undefined, QUESTION, person);
      const yes = await run({ kind: "panel", person, investigationId: id!, nodeId: "committee:SSBK", pacAnswer: "yes" }, depsFor(g));
      const no = await run({ kind: "panel", person, investigationId: id!, nodeId: "committee:SSBK", pacAnswer: "no" }, depsFor(g));
      const text = JSON.stringify([es, yes.es, no.es]).toLowerCase();
      for (const b of BANNED) expect(text).not.toContain(b);
    }
  });

  it("no total across channels: no key in any event adds money from more than one place", async () => {
    const g = guest();
    const { id } = await first(g);
    const { es } = await pressed(g, id!, "yes");
    const keys = new Set<string>();
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
        keys.add(k);
        walk(x);
      }
    };
    for (const t of panelTexts(es)) walk(JSON.parse(JSON.stringify(parseStatement(t) ?? {})));
    walk(es.filter((e) => e.type !== "done")); // done's timings are milliseconds, not money
    expect([...keys].filter((k) => /total|combined|sum|overall/i.test(k))).toEqual([]);
  });
});

// Review Focus 5 and Task 5: a full committee's board must fit a share. Measured on a 24-seat board SCALED UP IN MEMORY from the
// recorded data: the four recorded members, each copied six times under new bioguide ids, every row kept. Not real records.
describe("size of a full board (24 seats, scaled up in memory from the recordings)", { timeout: 60_000 }, () => {
  const scaled = (m: CommitteeMoney): CommitteeMoney => {
    const members = Array.from({ length: 6 }, (_, k) => m.members.map((x, i) => ({ ...x, bioguide: `Q${String(k * 10 + i).padStart(6, "0")}`, name: `${x.name} ${k + 1}` }))).flat();
    return { ...m, seats: { ...m.seats, count: members.length }, members };
  };

  it("draws every box with none capped, and the saved log of a first answer plus a yes fits MAX_SHARE_BYTES with room to spare", async () => {
    const g = guest();
    const reads = recordedReads({}, scaled);
    const a = await first(g, { reads });
    const b = await pressed(g, a.id!, "yes", { reads });
    for (const r of [a, b]) {
      expect(r.es.some((e) => e.type === "error" || e.type === "node_capped")).toBe(false);
    }
    expect(nodeIds(b.es).filter((n) => n.startsWith("member:")).length).toBeGreaterThan(4);
    const kept = (es: StreamEvent[]) => es.filter((e) => e.type !== "done");
    const bytes = Buffer.byteLength(JSON.stringify([kept(a.es), kept(b.es)]), "utf8");
    console.info(`committee board size: 24 seats scaled up in memory, first answer + yes = ${bytes} bytes of ${MAX_SHARE_BYTES}`);
    expect(bytes).toBeLessThan(MAX_SHARE_BYTES / 2);
  });
});

