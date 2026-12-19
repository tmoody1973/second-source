// Task 10: the saved committee board example. The fixture is the real share made on the Neon dev branch by the app's own Share
// button (POST /api/share) after the Banking question was asked live and the PAC answered yes on 2026-12-19 (FEC and lda.gov
// records, read live at 3:19 am Eastern; tests/fixtures/shares/committee-board-ssbk-anthropic.json, as readShare returns it).
// Opening it replays saved records: `fetch`, the model, the panel model and Autofix all throw if anything calls them. PGlite with
// the real migrations holds the share row under the example's own id; nothing here reads the dev database.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { eq } from "drizzle-orm";
import { investigationLog, shares, spendDaily } from "@/lib/db/schema";
import { createInvestigation, persistMap } from "@/lib/ask/persist";
import { GUEST_DAILY_REPLIES, PERSON_CAP_MESSAGE } from "@/lib/limits/config";
import { easternDay } from "@/lib/limits/spend";
import { handleAsk } from "@/lib/ask/handler";
import { EXAMPLE_OWNER, EXAMPLES } from "@/lib/examples";
import { LIVE_BOARDS_PER_HOUR, takeLiveBoard } from "@/lib/limits/live-boards";
import { committeeBoardProps } from "@/lib/openui/committee-board-schema";
import { readCommitteeBoard, savedBoardOf, savedExampleBoard } from "@/lib/share/saved-board";
import { replay } from "@/lib/share/replay";
import { MAX_SHARE_BYTES, readShare, type SavedShare } from "@/lib/share/store";
import type { StreamEvent } from "@/lib/stream/events";
import { events, jar } from "../api/ask-helpers";

const QUESTION = "Which Senate Banking members appear in Anthropic's money records?";
const SHARE_ID = "QzybFoys35J4GZfOWKjGJw";
const FIXTURE = JSON.parse(readFileSync("tests/fixtures/shares/committee-board-ssbk-anthropic.json", "utf8")) as SavedShare;
const READ_LINE = "Read from the FEC and lda.gov filings on 2026-12-19 at 3:19 am Eastern.";
const BANNED = ["received money", "donated by", "influence", "lobbied for", "lobbied against", "on behalf of the hearing", "bought", "paid off", "owned by", "controls"];

const strings = (v: unknown): string[] =>
  typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(strings) : v !== null && typeof v === "object" ? Object.values(v).flatMap(strings) : [];
const noModel = () => { throw new Error("no model call may be made opening a saved example"); };
const boardTexts = (s: SavedShare) => s.snapshot.segments.flatMap((g) => g.events.flatMap((e) => (e.type === "statements" && e.text.startsWith("committee_board = CommitteeBoard(") ? [e.text] : [])));

let db: Db;
beforeEach(async () => {
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("no fetch may be made opening a saved example"); }));
  db = await createTestDb();
  const investigationId = await createInvestigation(db, EXAMPLE_OWNER, { title: QUESTION, startQuestion: QUESTION, personSetting: "everyone" });
  await db.insert(shares).values({ id: SHARE_ID, investigationId, snapshot: FIXTURE.snapshot, bytes: Buffer.byteLength(JSON.stringify(FIXTURE.snapshot)), createdAt: new Date(FIXTURE.savedAt) });
}, 60_000);
afterEach(() => vi.unstubAllGlobals());

describe("the saved committee board example", { timeout: 60_000 }, () => {
  it("is the home page's third example, pointing at the share made on the live run", () => {
    expect(EXAMPLES).toHaveLength(3);
    expect(EXAMPLES[2]).toMatchObject({ question: QUESTION, shareId: SHARE_ID, savedAt: FIXTURE.savedAt });
  });

  it("opens from the database alone and replays with a throwing fetch and a throwing model: the map and the board, no call", async () => {
    const saved = await readShare(db, SHARE_ID);
    expect(saved?.snapshot.question).toBe(QUESTION);
    const s = replay(saved!.snapshot.segments);
    expect(s.map).not.toBe("");
    expect(s.panel).toContain("committee_board = CommitteeBoard(");
    expect(s.pacAnswers).toEqual({ SSBK: "yes" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("fits MAX_SHARE_BYTES", () => {
    const bytes = Buffer.byteLength(JSON.stringify(FIXTURE.snapshot));
    expect(bytes).toBe(344_653); // the share row's own byte count on dev
    expect(bytes).toBeLessThanOrEqual(MAX_SHARE_BYTES);
  });

  it("contains none of the banned phrases in any string it saved", () => {
    const all = strings(FIXTURE.snapshot).join("\n").toLowerCase();
    for (const phrase of BANNED) expect(all, phrase).not.toContain(phrase);
  });

  it("its board reads back into the board's own props, and is shown in the saved-copy wording: the person who saved this, never you", () => {
    const texts = boardTexts(FIXTURE);
    expect(texts.length).toBe(2); // the first answer's board, then the board after yes
    expect(readCommitteeBoard(texts[1]!)).not.toBeNull();
    const board = savedBoardOf(FIXTURE)!;
    expect(board.props.committee.code).toBe("SSBK");
    expect(board.props.company.slug).toBe("anthropic");
    expect(board.props.pacQuestion!.answer).toBe("yes");
    expect(board.props.pacQuestion!.answerText).toBe("The person who saved this answered yes.");
    expect(strings(board.props).join("\n")).not.toMatch(/You said|You answered/);
  });

  it("says when its filings were read, in the board footer", () => {
    const board = savedBoardOf(FIXTURE)!;
    expect(board.props.footer.lines.at(-1)).toBe(READ_LINE);
    expect(board.readLine).toBe(READ_LINE);
  });

  it("never says no lobbyists' gifts for a seat while lda.gov lists a client close to Anthropic that is not one of its names (final review 4)", () => {
    const board = savedBoardOf(FIXTURE)!;
    const kinds = board.props.rows.map((r) => r.lobbyists.kind);
    expect(kinds).not.toContain("none");
    expect(kinds).toContain("not_counted");
  });

  it("holds no total across the three channels: no total field, rows hold only their own cells, and each figure is its own rows' sum", () => {
    const board = savedBoardOf(FIXTURE)!;
    const keys = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap(keys) : v !== null && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => [k, ...keys(x)]) : []);
    expect(keys(board.props).filter((k) => /total|combined|sum/i.test(k))).toEqual([]);
    const ROW_KEYS = ["bioguideId", "name", "party", "state", "title", "employees", "viaJoint", "pac", "lobbyists"];
    const cents = (n: number) => Math.round(n * 100);
    let figures = 0;
    for (const r of board.props.rows) {
      expect(Object.keys(r).sort()).toEqual([...ROW_KEYS].sort());
      for (const c of [r.employees, r.pac, r.lobbyists, r.viaJoint.cell]) {
        if (c.kind !== "figure") continue;
        figures += 1;
        // A channel's figure is the sum of its own listed filings and nothing else: never another channel's money added in.
        expect(cents(c.amountUsd), r.name).toBe(c.sourceRefs.reduce((a, x) => a + cents(x.amountUsd), 0));
        expect(c.rowCount, r.name).toBe(c.sourceRefs.length);
      }
    }
    expect(figures).toBeGreaterThan(0);
    expect(committeeBoardProps.safeParse(board.props).success).toBe(true);
  });
});

describe("the handler's fallback when a live board is refused (decision 065)", { timeout: 60_000 }, () => {
  const ask = (question: string) =>
    handleAsk(new Request("http://localhost/api/ask", { method: "POST", body: JSON.stringify({ kind: "first_answer", person: "reporter", question }), headers: { "content-type": "application/json" } }), {
      db, cookies: jar("7c1e0d52-8a3b-4f6c-9d2e-0b1a2c3d4e5f"), session: noModel, panelSession: noModel, repair: noModel,
    });
  const fillHour = async () => { for (let i = 0; i < LIVE_BOARDS_PER_HOUR; i++) await takeLiveBoard(db, new Date()); };
  const panel = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" && e.target === "panel" ? [e.text] : [])).join("\n");

  it("reads the example board from its share in this database", async () => {
    const board = await savedExampleBoard(db);
    expect(board).toMatchObject({ question: QUESTION, savedAt: FIXTURE.savedAt, readLine: READ_LINE });
  });

  // Final review Minor: each refusal read the ~344 KB share row; it never changes, so it is read once per process (per database).
  it("is read once: a second refusal reads no share row; a database without the row is asked again next time", async () => {
    const board = await savedExampleBoard(db);
    await db.delete(shares).where(eq(shares.id, SHARE_ID));
    expect(await savedExampleBoard(db)).toBe(board);
    const empty = await createTestDb();
    expect(await savedExampleBoard(empty)).toBeNull();
    const investigationId = await createInvestigation(empty, EXAMPLE_OWNER, { title: QUESTION, startQuestion: QUESTION, personSetting: "everyone" });
    await empty.insert(shares).values({ id: SHARE_ID, investigationId, snapshot: FIXTURE.snapshot, bytes: 1, createdAt: new Date(FIXTURE.savedAt) });
    expect(await savedExampleBoard(empty)).toMatchObject({ question: QUESTION, readLine: READ_LINE }); // a null was not kept
  });

  it("the same committee and company: the saved board, as saved, with its read time, then the limit line; no fetch, no model", async () => {
    await fillHour();
    const res = await ask(QUESTION);
    const es = await events(res);
    expect(res.headers.get("x-investigation-id")).toBeNull();
    const text = panel(es);
    expect(text).toContain("so this is the saved example board for the same committee and company, saved Dec 19, 2026.");
    const limit = es.find((e) => e.type === "limit");
    expect(limit?.type === "limit" && text.startsWith(`fallback_note = TextBlock(${JSON.stringify(limit.message)}`.slice(0, -1))).toBe(true); // the reason first
    expect(text).toContain(READ_LINE);
    expect(text).toContain("The person who saved this answered yes.");
    expect(text).not.toMatch(/You said|You answered/);
    expect(es.map((e) => e.type).slice(-2)).toEqual(["limit", "done"]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("another committee: the saved board under its own committee, with the line that it is a saved example for a different question", async () => {
    await fillHour();
    const es = await events(await ask("Which Senate Committee on Finance members appear in Anthropic's money records?"));
    const text = panel(es);
    expect(text).toContain("It is not a board for Senate Committee on Finance and Anthropic.");
    expect(text).toContain('committee_board = CommitteeBoard({code: "SSBK"');
    expect(text).not.toContain('code: "SSFI"');
    expect(es.map((e) => e.type).slice(-2)).toEqual(["limit", "done"]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("a refused committee box press shows the saved board but saves nothing in the visitor's log, however often it is pressed", async () => {
    const visitor = "7c1e0d52-8a3b-4f6c-9d2e-0b1a2c3d4e5f";
    const id = await createInvestigation(db, `guest:${visitor}`, { title: QUESTION, startQuestion: QUESTION, personSetting: "reporter" });
    await persistMap(db, id, [{ id: "committee:SSBK", kind: "committee", label: "Senate Banking", tier: "ground_truth" }], []);
    await db.insert(spendDaily).values({ day: easternDay(), who: `guest:${visitor}`, cents: 0, replies: GUEST_DAILY_REPLIES });
    const press = () =>
      handleAsk(new Request("http://localhost/api/ask", { method: "POST", body: JSON.stringify({ kind: "panel", person: "reporter", investigationId: id, nodeId: "committee:SSBK", pacAnswer: "yes" }), headers: { "content-type": "application/json" } }), {
        db, cookies: jar(visitor), session: noModel, panelSession: noModel, repair: noModel,
      });
    for (let i = 0; i < 3; i++) {
      const es = await events(await press());
      expect(panel(es)).toContain("so this is the saved example board for the same committee and company");
      expect(es.find((e) => e.type === "limit")).toMatchObject({ reason: "person_cap" });
      expect(panel(es).startsWith(`fallback_note = TextBlock(${JSON.stringify(PERSON_CAP_MESSAGE)}`.slice(0, -1))).toBe(true);
    }
    expect(await db.select().from(investigationLog).where(eq(investigationLog.investigationId, id))).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("with no share row for the example (production before the copy): the limit line alone, never a made-up board", async () => {
    await db.delete(shares);
    await fillHour();
    const es = await events(await ask(QUESTION));
    expect(es.map((e) => e.type)).toEqual(["limit", "done"]);
  });
});
