// The committee board's request path (Task 8, decision 063). A committee-and-company question, or a press on a committee box,
// is answered by the server from records with NO model call, on the same NDJSON events a first answer sends: the map (checked by
// checkStream with the checks committeeMapChecks gives for these very lines, decision 062's trust boundary), a note when members
// are held back, the board, the PAC question, done. No model runs, so nothing is spent; every build counts one reply on the
// person's daily allowance, and a build that reads the sources takes one of the app's live boards an hour (decision 064). The
// reads are kept per committee, company and Eastern day (lib/money/cache.ts), so a press or an answer the same day reads nothing.
// The money is always read with the company's candidate PAC, so the read never depends on the person's answer; the answer only
// decides what is shown (rule 3). The answer travels with the request and is kept in the saved log (`committee_confirm`).
import type { Db } from "@/lib/db/client";
import { easternDay } from "@/lib/eastern-day";
import { charge, settle, type Who } from "@/lib/limits/spend";
import { easternClock, liveBoardsMessage, takeLiveBoard } from "@/lib/limits/live-boards";
import { getCachedBoard, putCachedBoard, type BoardKey, type BoardReads, type CachedBoard } from "@/lib/money/cache";
import { checkStream, type CheckDeps } from "@/lib/map/check-stream";
import { committeeName } from "@/lib/member/roster";
import { committeeBoard, type PacAnswer } from "@/lib/money/board";
import { committeeMoney, type CommitteeMoney, type CommitteeMoneyQuery } from "@/lib/money/committee-money";
import { CONFIRMED_COMPANIES, companyBySlug, type ConfirmedCompany } from "@/lib/money/companies";
import { committeeMapChecks, committeeMapHeldBack, committeeMapLines } from "@/lib/money/map";
import { pacEvidence, type PacEvidence } from "@/lib/money/pac-evidence";
import { COMMITTEE_MAP_MAX_NEW_NODES } from "@/lib/openui/caps";
import { literal } from "@/lib/openui/literal";
import { plainFor, type Person } from "@/lib/openui/persons-core";
import { committeeBoardStatement } from "@/lib/panel/statements";
import type { StreamEvent } from "@/lib/stream/events";
import type { AskBody } from "./body";
import { committeeScope, type CommitteeQuestion } from "./committee-scope";
import { mapRowOf } from "./map-rows";
import { createInvestigation, persistMap, startQuestionOf, type MapLinkRow, type MapNodeRow } from "./persist";
import { readLog } from "@/lib/share/log";
import { fallbackNote, type AskedBoard, type SavedBoard } from "@/lib/share/saved-board";
import type { AskStart } from "./run";

/** The two reads behind a board: live by default (FEC and lda.gov), recorded in tests. `signal`: the person left, stop reading. */
export type CommitteeReads = { money: (q: CommitteeMoneyQuery, signal?: AbortSignal) => Promise<CommitteeMoney>; evidence: (co: ConfirmedCompany) => Promise<PacEvidence | null> };
const LIVE: CommitteeReads = { money: (q, signal) => committeeMoney(q, {}, signal), evidence: (co) => pacEvidence(co) };
/** A saved board shown when a live one is refused (the saved example, decision 065); null when there is none. The board is
 *  drawn as saved, under its own committee and company, whatever `key` asked: the note above it says whether they match. */
export type FallbackBoard = (key: BoardKey) => Promise<SavedBoard | null>;
/** `now`: the request's clock (the cache day, the hour counted, the board's read time); the real one by default. */
export type CommitteeDeps = { db: Db; owner: string; who: Who; signal: AbortSignal; reads?: Partial<CommitteeReads>; now?: () => Date; fallbackBoard?: FallbackBoard };

/** Where a build's reads come from, settled before anything is sent: reads kept today, or a live read (to keep) at `at`. */
type Source = { kind: "kept"; board: CachedBoard } | { kind: "live"; key: BoardKey; at: Date };
type Run = { scope: CommitteeQuestion; answer: PacAnswer; person: Person; title: string; source: Source };
type Built = { lines: string; checks: Pick<CheckDeps, "lookup" | "fec" | "backing">; heldBack: number; board: string; confirm: StreamEvent };

const FAILED: StreamEvent = { type: "error", message: "The answer could not be completed. Try again." };
const errorClass = (e: unknown): string => (e instanceof Error ? e.constructor.name : typeof e);
const done = (t0: number, first: number | null): StreamEvent => ({ type: "done", timings: { firstStatementsMs: first, totalMs: Math.round(performance.now() - t0) } });
const app = (target: "map" | "panel", text: string): StreamEvent => ({ type: "statements", target, text, by: "app" });

/** A member box's panel on a committee board's map (decision 063): the member card is built from a bill's record, and a committee
 *  map has no bill, so the panel says where this member's records are: their row on the board. Written by the app; nothing read. */
const MEMBER = "This member's gifts on file are in their row of the committee board. Press the committee box on the map to open the board.";
/** A committee or member box on a map that was not started as a board question: true on any map, and how to ask one. */
const NOT_BOARD = `This map was not started as a committee board question. To see one, ask, for example: ${JSON.stringify("Which Senate Banking members appear in Anthropic's money records?")}`;

/** The first day of the current Congress's first (odd) year: the earliest gift the board reads. */
export const boardSince = (d: Date): string => `${d.getUTCFullYear() - (d.getUTCFullYear() % 2 === 0 ? 1 : 0)}-01-01`;

const SET_UP = `I do not have records set up for that. Committee boards are set up for ${CONFIRMED_COMPANIES.map((c) => c.label).join(", ")} only, on a Senate committee asked by its full name (for example, Senate Committee on Finance) or "Senate Banking".`;

/** One app-written line in its own panel, nothing read and nothing guessed (Review Focus 6, and the boxes above). */
async function* plainAnswer(title: string, text = SET_UP): AsyncGenerator<StreamEvent> {
  const t0 = performance.now();
  yield app("panel", `t = TextBlock(${literal(text)})\n`);
  yield app("panel", `panel = Panel(${literal(title)}, [t], "Committee")\n`);
  yield done(t0, 0);
}

/** The board's footer line saying when its filings were read: a kept board keeps its first read's time, never "just now". */
export const readLine = (readAt: string): string => `Read from the FEC and lda.gov filings on ${easternDay(readAt)} at ${easternClock(new Date(readAt))} Eastern.`;

/** The reads kept today, or read now and kept when every part could be checked (a failure to keep them still shows the board). */
async function readsFor(run: Run, company: ConfirmedCompany, pacCommitteeId: string, deps: CommitteeDeps): Promise<CachedBoard | null> {
  const { source } = run;
  if (source.kind === "kept") return source.board;
  const reads = { ...LIVE, ...deps.reads };
  const { clientName, clientNames, employerSpellings } = company;
  const q: CommitteeMoneyQuery = { committeeCode: run.scope.committeeCode, company: { clientName, clientNames, employerSpellings, pacCommitteeId }, since: boardSince(source.at) };
  const [money, evidence] = await Promise.all([reads.money(q, deps.signal), reads.evidence(company)]);
  if (!evidence) return null;
  const got: BoardReads = { money, evidence };
  await putCachedBoard(deps.db, source.key, got, source.at).catch((e: unknown) => console.error(`committee board: keeping the reads failed (${errorClass(e)})`));
  return { ...got, readAt: source.at.toISOString() };
}

/** Every piece of the answer, built before anything is sent: a read or a builder that throws gives null, never part of a board. */
async function build(run: Run, deps: CommitteeDeps): Promise<Built | null> {
  const company = companyBySlug(run.scope.companySlug);
  const candidate = company?.candidatePac;
  if (!company || !candidate) return null;
  try {
    const got = await readsFor(run, company, candidate.committeeId, deps);
    if (!got) return null;
    const { money, evidence } = got;
    const pac = { evidence, confirmed: run.answer };
    const props = committeeBoard({ money, company, pac, plain: plainFor(run.person) });
    const board = committeeBoardStatement({ ...props, footer: { ...props.footer, lines: [...props.footer.lines, readLine(got.readAt)] } });
    const { committee: c, grade } = evidence;
    const answer = run.answer === null ? null : run.answer ? "yes" : "no";
    return {
      lines: committeeMapLines({ money, company, pac }).join(""),
      // Decision 062: valid only for checkStream over these lines, built from this same money and answer.
      checks: committeeMapChecks(money, pac),
      heldBack: committeeMapHeldBack({ money, company, pac }),
      board,
      confirm: { type: "committee_confirm", committeeCode: run.scope.committeeCode, companySlug: company.slug, pac: { committeeId: c.id, name: c.name, affiliatedCommitteeName: c.affiliatedCommitteeName, grade }, answer },
    };
  } catch (e) {
    if (!deps.signal.aborted) console.error(`committee board: building the answer failed (${errorClass(e)})`);
    return null;
  }
}

async function* boardEvents(run: Run, deps: CommitteeDeps, existing: ReadonlySet<string>): AsyncGenerator<StreamEvent> {
  if (deps.signal.aborted) return;
  const built = await build(run, deps);
  if (deps.signal.aborted) return; // the person left: nothing more is drawn
  if (!built) return void (yield FAILED);
  try {
    const lines = (async function* () { yield built.lines; })();
    for await (const e of checkStream(lines, { ...built.checks, maxNewNodes: COMMITTEE_MAP_MAX_NEW_NODES, existingNodeIds: existing })) {
      yield e.type === "statements" ? { ...e, by: "app" as const } : e;
    }
  } catch (e) {
    console.error(`committee board: checking the map failed (${errorClass(e)})`);
    return void (yield FAILED);
  }
  if (built.heldBack > 0) yield { type: "committee_map", heldBack: built.heldBack };
  yield app("panel", built.board);
  yield app("panel", `panel = Panel(${literal(run.title)}, [committee_board], "Committee")\n`);
  yield built.confirm;
}

/** The events, the boxes they drew saved as the stream ends (however it ends), then done. */
async function* boardStream(run: Run, deps: CommitteeDeps, investigationId: string, known: readonly string[]): AsyncGenerator<StreamEvent> {
  const t0 = performance.now();
  let first: number | null = null;
  const nodes = new Map<string, MapNodeRow>();
  const links: MapLinkRow[] = [];
  try {
    for await (const e of boardEvents(run, deps, new Set(known))) {
      const row = mapRowOf(e);
      if (row.node) nodes.set(row.node.id, row.node);
      if (row.link) links.push(row.link);
      if (e.type === "statements" && first === null) first = Math.round(performance.now() - t0);
      yield e;
    }
  } finally {
    await persistMap(deps.db, investigationId, [...nodes.values()], links).catch((e: unknown) => console.error(`committee board: saving the map failed (${errorClass(e)})`));
  }
  if (deps.signal.aborted) return;
  yield done(t0, first);
}

/** A refused build: the saved board then the line when one is given (decision 065), else the line alone. Never "no records found". */
type Gate = { ok: true; source: Source } | { ok: false; line: StreamEvent; saved: SavedBoard | null };

async function refused(deps: CommitteeDeps, key: BoardKey, line: StreamEvent): Promise<Gate> {
  const saved = (await deps.fallbackBoard?.(key).catch((e: unknown) => (console.error(`committee board: the saved board failed (${errorClass(e)})`), null))) ?? null;
  return { ok: false, line, saved };
}

/**
 * Decision 064, before anything is read or an investigation is made: every build counts one reply on the person's daily
 * allowance (and their network's); reads kept today are used as they are; otherwise the build takes one of this hour's live
 * boards, and when none is left the reply is given back and the build is refused with no read at all.
 */
async function gate(deps: CommitteeDeps, key: BoardKey, at: Date): Promise<Gate> {
  const paid = await charge(deps.db, deps.who, "board", key.day);
  if (!paid.ok) return refused(deps, key, { type: "limit", reason: paid.reason, message: paid.message });
  const kept = await getCachedBoard(deps.db, key);
  if (kept) return { ok: true, source: { kind: "kept", board: kept } };
  if (await takeLiveBoard(deps.db, at)) return { ok: true, source: { kind: "live", key, at } };
  await settle(deps.db, deps.who, "board", key.day, { reserved: 0, cents: 0, refundReply: true });
  return refused(deps, key, { type: "limit", reason: "live_boards", message: liveBoardsMessage(at) });
}

async function* single(line: StreamEvent): AsyncGenerator<StreamEvent> {
  yield line;
  yield done(performance.now(), null);
}

/** A refused build with a saved board (decision 065): a note (the refusal's reason first, then what the board is and when it was
 *  read), the saved board as
 *  the server sent it when it was saved (its own committee, company and PAC answer, in the saved-copy wording), then the
 *  refusal's line (last: the browser draws nothing after a limit), then done. No map, no PAC answer saved, nothing read. */
async function* savedStream(saved: SavedBoard, asked: AskedBoard, line: StreamEvent): AsyncGenerator<StreamEvent> {
  const t0 = performance.now();
  const reason = line.type === "limit" ? line.message : "";
  yield app("panel", `fallback_note = TextBlock(${literal(fallbackNote(saved, asked, reason).trim())})\n`);
  yield app("panel", committeeBoardStatement(saved.props));
  yield app("panel", `panel = Panel(${literal(`Saved example: ${saved.question}`)}, [fallback_note, committee_board], "Committee")\n`);
  yield line;
  yield done(t0, 0);
}

/** A refused gate's events: the saved board and the line, or the line alone. */
const refusal = (g: Extract<Gate, { ok: false }>, asked: AskedBoard): AsyncGenerator<StreamEvent> => (g.saved ? savedStream(g.saved, asked, g.line) : single(g.line));

const answerOf = (a: "yes" | "no" | null | undefined): PacAnswer => (a == null ? null : a === "yes");

/** The first yes or no saved in this investigation's log for this committee (decision 063): it wins over any later answer, so two
 *  tabs or a hand-built request can never show a board and a map that disagree. null when none is saved yet. */
async function savedAnswer(deps: CommitteeDeps, investigationId: string, code: string): Promise<"yes" | "no" | null> {
  const log = await readLog(deps.db, deps.owner, investigationId);
  const events = (log?.segments ?? []).flatMap((s) => s.events);
  const first = events.find((e) => e.type === "committee_confirm" && e.committeeCode === code && e.answer !== null);
  return first?.type === "committee_confirm" ? first.answer : null;
}

const keyOf = (scope: CommitteeQuestion, at: Date): BoardKey => ({ committeeCode: scope.committeeCode, companySlug: scope.companySlug, day: easternDay(at) });


/** The board's answer to this request, or null when the request is not the board's (the model's path then runs as before). */
export async function committeeAsk(body: AskBody, deps: CommitteeDeps, known: readonly string[]): Promise<AskStart | null> {
  const at = deps.now?.() ?? new Date();
  if (body.kind === "first_answer") {
    const question = (body.question ?? "").trim();
    const scope = committeeScope(question);
    if (scope === null) return null;
    if (scope.status === "unknown") return { status: "ok", investigationId: null, events: plainAnswer(question) };
    const g = await gate(deps, keyOf(scope, at), at);
    // As a refused charge: nothing made, so nothing saved (a saved board is a saved copy already).
    if (!g.ok) return { status: "ok", investigationId: null, events: refusal(g, { ...scope, answer: null }), record: false };
    const id = body.investigationId ?? (await createInvestigation(deps.db, deps.owner, { title: question.slice(0, 80), startQuestion: question, personSetting: body.person }));
    return { status: "ok", investigationId: id, events: boardStream({ scope, answer: null, person: body.person, title: question, source: g.source }, deps, id, known) };
  }
  const node = body.nodeId ?? "";
  if (!node.startsWith("committee:") && !node.startsWith("member:")) return null;
  if (!known.includes(node)) return { status: "bad_node" };
  const id = body.investigationId as string; // parseBody requires one for a panel, and ask() has checked it is this owner's
  const member = node.startsWith("member:");
  const code = node.slice("committee:".length);
  const title = member ? "Committee member" : (committeeName(code) ?? code);
  // The company is the investigation's own question's: a box press never names one.
  const start = committeeScope((await startQuestionOf(deps.db, id)) ?? "");
  if (start?.status !== "ok") return { status: "ok", investigationId: id, events: plainAnswer(title, NOT_BOARD) };
  if (member) return { status: "ok", investigationId: id, events: plainAnswer(title, MEMBER) };
  const answer = answerOf((await savedAnswer(deps, id, code)) ?? body.pacAnswer);
  const scope: CommitteeQuestion = { committeeCode: code, companySlug: start.companySlug };
  const g = await gate(deps, keyOf(scope, at), at);
  // A refusal is not saved in the log (decision 065): it can be repeated at no cost, and the saved board alone is ~160 KB.
  if (!g.ok) return { status: "ok", investigationId: id, events: refusal(g, { ...scope, answer: answer === null ? null : answer ? "yes" : "no" }), record: false };
  return { status: "ok", investigationId: id, events: boardStream({ scope, answer, person: body.person, title, source: g.source }, deps, id, known) };
}
