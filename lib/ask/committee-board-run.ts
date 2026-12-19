// The committee board's request path (Task 8, decision 063). A committee-and-company question, or a press on a committee box,
// is answered by the server from records with NO model call, on the same NDJSON events a first answer sends: the map (checked by
// checkStream with the checks committeeMapChecks gives for these very lines, decision 062's trust boundary), a note when members
// are held back, the board, the PAC question, done. No model runs, so nothing is spent; every build counts one reply on the
// person's daily allowance, and a build that reads the sources takes one of the app's live boards an hour (decision 064). The
// reads are kept per committee, company and Eastern day (lib/money/cache.ts), so a press or an answer the same day reads nothing.
// The money is always read with the company's candidate PAC, so the read never depends on the person's answer; the answer only
// decides what is shown (rule 3). The answer travels with the request and is kept in the saved log (`committee_confirm`).
// A company not set up (decision 066) takes two steps: the resolver step reads FEC's employer summary and sends the spellings for
// the person to tick (`committee_employers`, no board); the pick builds the board from exactly the ticked spellings, with no PAC.
// The read and the build are one live board against the hour's limit: a live resolver read leaves a token the first build uses.
import type { Db } from "@/lib/db/client";
import { easternDay } from "@/lib/eastern-day";
import { charge, settle, type Who } from "@/lib/limits/spend";
import { easternClock, liveBoardsMessage, takeLiveBoard } from "@/lib/limits/live-boards";
import { getCachedBoard, getCachedSpellings, putCachedBoard, putCachedSpellings, putPrepaid, takePrepaid, type BoardKey, type BoardReads, type CachedBoard } from "@/lib/money/cache";
import { checkStream, type CheckDeps } from "@/lib/map/check-stream";
import { committeeName } from "@/lib/member/roster";
import { committeeBoard, type PacAnswer } from "@/lib/money/board";
import { committeeMoney, type CommitteeMoney, type CommitteeMoneyQuery } from "@/lib/money/committee-money";
import { CONFIRMED_COMPANIES, type ConfirmedCompany } from "@/lib/money/companies";
import { checkTicked, cycleOf, findEmployerSpellings, resolvedCompany, type Spellings } from "@/lib/money/resolver";
import { committeeMapChecks, committeeMapHeldBack, committeeMapLines } from "@/lib/money/map";
import { pacEvidence, type PacEvidence } from "@/lib/money/pac-evidence";
import { COMMITTEE_MAP_MAX_NEW_NODES } from "@/lib/openui/caps";
import { literal } from "@/lib/openui/literal";
import { plainFor, type Person } from "@/lib/openui/persons-core";
import { committeeBoardStatement } from "@/lib/panel/statements";
import type { StreamEvent } from "@/lib/stream/events";
import type { AskBody } from "./body";
import { committeeScope, type CommitteeQuestion, type CommitteeRequest } from "./committee-scope";
import { choiceOf, clientChoice, listedEmployers, otherCompany, NO_COMMITTEE, NO_LIST, NOT_LISTED, PICK_FIRST, pickedEmployers, pickedEvent, UNCLEAR, type EmployersEvent } from "./committee-resolve";
import type { ClientAnswer } from "@/lib/money/board/clients";
import { mapRowOf } from "./map-rows";
import { createInvestigation, persistMap, startQuestionOf, type MapLinkRow, type MapNodeRow } from "./persist";
import { readLog } from "@/lib/share/log";
import { fallbackNote, type AskedBoard, type SavedBoard } from "@/lib/share/saved-board";
import type { AskStart } from "./run";

/** The reads behind a board: live by default (FEC and lda.gov), recorded in tests. `signal`: the person left, stop reading.
 *  `employers`: the resolver's read for a company not set up (FEC's employer summary for the period `at` falls in). */
export type CommitteeReads = {
  money: (q: CommitteeMoneyQuery, signal?: AbortSignal) => Promise<CommitteeMoney>;
  evidence: (co: ConfirmedCompany) => Promise<PacEvidence | null>;
  employers: (company: string, at: Date) => Promise<Spellings>;
};
const LIVE: CommitteeReads = { money: (q, signal) => committeeMoney(q, {}, signal), evidence: (co) => pacEvidence(co), employers: (co, at) => findEmployerSpellings(co, { cycle: cycleOf(at) }) };
/** A saved board shown when a live one is refused (the saved example, decision 065); null when there is none. The board is
 *  drawn as saved, under its own committee and company, whatever `key` asked: the note above it says whether they match. */
export type FallbackBoard = (key: BoardKey) => Promise<SavedBoard | null>;
/** `now`: the request's clock (the cache day, the hour counted, the board's read time); the real one by default. */
/** `companies`: the companies set up (lib/money/companies.ts by default); any other is resolved by its spellings. */
export type CommitteeDeps = { db: Db; owner: string; who: Who; signal: AbortSignal; reads?: Partial<CommitteeReads>; now?: () => Date; fallbackBoard?: FallbackBoard; companies?: readonly ConfirmedCompany[] };

/** Where a build's reads come from, settled before anything is sent: reads kept today, or a live read (to keep) at `at`. */
type Source = { kind: "kept"; board: CachedBoard } | { kind: "live"; key: BoardKey; at: Date };
/** `extra`: an event sent after the board (the spellings a resolved company's board was built from). */
/** `clients`: a resolved company's lobbying client answer (decision 067); absent for a company set up, which has no question. */
/** `day`: the Eastern day the reply was charged on, so a failed build gives it back on the same row. */
type Run = { scope: CommitteeQuestion; company: ConfirmedCompany; answer: PacAnswer; person: Person; title: string; source: Source; day: string; extra?: StreamEvent; clients?: ClientAnswer };
/** `confirm` null: the company has no PAC set up, so there is no PAC question (decision 066). */
type Built = { lines: string; checks: Pick<CheckDeps, "lookup" | "fec" | "backing">; heldBack: number; board: string; confirm: StreamEvent | null };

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

/** One app-written line in its own panel, nothing read and nothing guessed (Review Focus 6, and the boxes above). */
async function* plainAnswer(title: string, text: string): AsyncGenerator<StreamEvent> {
  const t0 = performance.now();
  yield app("panel", `t = TextBlock(${literal(text)})\n`);
  yield app("panel", `panel = Panel(${literal(title)}, [t], "Committee")\n`);
  yield done(t0, 0);
}

/** The board's footer line saying when its filings were read: a kept board keeps its first read's time, never "just now". */
export const readLine = (readAt: string): string => `Read from the FEC and lda.gov filings on ${easternDay(readAt)} at ${easternClock(new Date(readAt))} Eastern.`;

/** The reads kept today, or read now and kept when every part could be checked (a failure to keep them still shows the board). */
async function readsFor(run: Run, deps: CommitteeDeps): Promise<CachedBoard | null> {
  const { source, company } = run;
  if (source.kind === "kept") return source.board;
  const reads = { ...LIVE, ...deps.reads };
  const { clientName, clientNames, employerSpellings, candidatePac, clientIds } = company;
  const pacId = candidatePac ? { pacCommitteeId: candidatePac.committeeId } : {}; // no PAC set up: none is read (decision 066)
  // ponytail: a confirmed client set re-reads the whole money under its own key (FEC too); per-channel kept reads if that costs
  const ids = clientIds?.length ? { clientIds } : {}; // decision 067: person-confirmed lda.gov client ids
  const q: CommitteeMoneyQuery = { committeeCode: run.scope.committeeCode, company: { clientName, clientNames, employerSpellings, ...pacId, ...ids }, since: boardSince(source.at) };
  const [money, evidence] = await Promise.all([reads.money(q, deps.signal), candidatePac ? reads.evidence(company) : null]);
  if (candidatePac && !evidence) return null;
  const got: BoardReads = { money, evidence };
  await putCachedBoard(deps.db, source.key, got, source.at).catch((e: unknown) => console.error(`committee board: keeping the reads failed (${errorClass(e)})`));
  return { ...got, readAt: source.at.toISOString() };
}

/** Every piece of the answer, built before anything is sent: a read or a builder that throws gives null, never part of a board. */
async function build(run: Run, deps: CommitteeDeps): Promise<Built | null> {
  const { company } = run;
  try {
    const got = await readsFor(run, deps);
    if (!got) return null;
    const { money, evidence } = got;
    const pac = evidence ? { evidence, confirmed: run.answer } : null;
    const props = committeeBoard({ money, company, pac, clients: run.clients === undefined ? null : { answer: run.clients }, plain: plainFor(run.person) });
    const board = committeeBoardStatement({ ...props, footer: { ...props.footer, lines: [...props.footer.lines, readLine(got.readAt)] } });
    const answer = run.answer === null ? null : run.answer ? "yes" : "no";
    return {
      lines: committeeMapLines({ money, company, pac }).join(""),
      // Decision 062: valid only for checkStream over these lines, built from this same money and answer.
      checks: committeeMapChecks(money, pac),
      heldBack: committeeMapHeldBack({ money, company, pac }),
      board,
      confirm: evidence ? { type: "committee_confirm", committeeCode: run.scope.committeeCode, companySlug: company.slug, pac: { committeeId: evidence.committee.id, name: evidence.committee.name, affiliatedCommitteeName: evidence.committee.affiliatedCommitteeName, grade: evidence.grade }, answer } : null,
    };
  } catch (e) {
    if (!deps.signal.aborted) console.error(`committee board: building the answer failed (${errorClass(e)})`);
    return null;
  }
}

/** The working view's read step (final review Important 2): a live read takes about 140 s, so it is said as it starts, on the
 *  step the model's own committee tool uses ("Reading campaign money records"). Reads kept today send none: nothing is read. */
const readStep = (t0: number, state: "running" | "done" | "could_not_check"): StreamEvent =>
  ({ type: "activity", atMs: Math.round(performance.now() - t0), id: "committee_board_read", step: "get_committee_money", state, source: "fec" });

async function* boardEvents(run: Run, deps: CommitteeDeps, existing: ReadonlySet<string>, t0: number): AsyncGenerator<StreamEvent> {
  if (deps.signal.aborted) return;
  const live = run.source.kind === "live";
  if (live) yield readStep(t0, "running");
  const built = await build(run, deps);
  // No board, so the reply charged for it is given back, once; a live slot the read took is kept (the read started, Task 9).
  if (!built) await settle(deps.db, deps.who, "board", run.day, { reserved: 0, cents: 0, refundReply: true }).catch((e: unknown) => console.error(`committee board: giving the reply back failed (${errorClass(e)})`));
  if (deps.signal.aborted) return; // the person left: nothing more is drawn
  if (live) yield readStep(t0, built ? "done" : "could_not_check");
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
  if (built.confirm) yield built.confirm;
  if (run.extra) yield run.extra;
}

/** The events, the boxes they drew saved as the stream ends (however it ends), then done. */
async function* boardStream(run: Run, deps: CommitteeDeps, investigationId: string, known: readonly string[]): AsyncGenerator<StreamEvent> {
  const t0 = performance.now();
  let first: number | null = null;
  const nodes = new Map<string, MapNodeRow>();
  const links: MapLinkRow[] = [];
  try {
    for await (const e of boardEvents(run, deps, new Set(known), t0)) {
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

async function refused(deps: CommitteeDeps, key: BoardKey, line: StreamEvent): Promise<Extract<Gate, { ok: false }>> {
  const saved = (await deps.fallbackBoard?.(key).catch((e: unknown) => (console.error(`committee board: the saved board failed (${errorClass(e)})`), null))) ?? null;
  return { ok: false, line, saved };
}

type Admit<T> = { ok: true; kept: T | null } | { ok: false; line: StreamEvent };

/**
 * Decision 064, before anything is read or an investigation is made: every press counts one reply on the person's daily
 * allowance (and their network's); reads kept today are used as they are; otherwise the press takes one of this hour's live
 * boards (or the token a live resolver read left, decision 066), and when none is left the reply is given back and the press is
 * refused with no read at all.
 */
async function admit<T>(deps: CommitteeDeps, day: string, at: Date, kept: () => Promise<T | null>, prepaid: () => Promise<boolean> = async () => false): Promise<Admit<T>> {
  const paid = await charge(deps.db, deps.who, "board", day);
  if (!paid.ok) return { ok: false, line: { type: "limit", reason: paid.reason, message: paid.message } };
  const got = await kept();
  if (got) return { ok: true, kept: got };
  // The presenter's browser (lib/limits/guest.ts) is never refused by the hour's cap: it takes a board while any is left, and
  // builds anyway once none is (final review D5). Its own daily row, charged above, still holds.
  if ((await prepaid()) || (await takeLiveBoard(deps.db, at)) || (deps.who.kind === "guest" && deps.who.presenter === true)) return { ok: true, kept: null };
  await settle(deps.db, deps.who, "board", day, { reserved: 0, cents: 0, refundReply: true });
  return { ok: false, line: { type: "limit", reason: "live_boards", message: liveBoardsMessage(at) } };
}

async function gate(deps: CommitteeDeps, key: BoardKey, at: Date, prepaid?: () => Promise<boolean>): Promise<Gate> {
  const a = await admit(deps, key.day, at, () => getCachedBoard(deps.db, key), prepaid);
  if (!a.ok) return refused(deps, key, a.line);
  return { ok: true, source: a.kept ? { kind: "kept", board: a.kept } : { kind: "live", key, at } };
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
const plainStart = (id: string | null, title: string, text: string): AskStart => ({ status: "ok", investigationId: id, events: plainAnswer(title, text), record: false });
const companyOf = (deps: CommitteeDeps, slug: string): ConfirmedCompany | null => (deps.companies ?? CONFIRMED_COMPANIES).find((c) => c.slug === slug) ?? null;

async function* one(e: StreamEvent): AsyncGenerator<StreamEvent> {
  const t0 = performance.now();
  yield e;
  yield done(t0, null);
}

type Resolve = Extract<CommitteeRequest, { kind: "needs_resolving" }>;

/** The live resolver read. An unexpected throw gives the reply back and keeps the slot (the read started, Task 9's rule): null. */
async function readSpellings(deps: CommitteeDeps, day: string, company: string, at: Date): Promise<Spellings | null> {
  try {
    return await ({ ...LIVE, ...deps.reads }).employers(company, at);
  } catch (e) {
    console.error(`committee board: the resolver read failed (${errorClass(e)})`);
    await settle(deps.db, deps.who, "board", day, { reserved: 0, cents: 0, refundReply: true });
    return null;
  }
}

/** The resolver step (decision 066): the spellings for the person to tick, read once a day per name; no board is built. A live
 *  read takes one of the hour's boards and leaves a token, so the first board built from it in this investigation is free. */
async function resolveStep(body: AskBody, r: Resolve, deps: CommitteeDeps, at: Date): Promise<AskStart> {
  const day = easternDay(at);
  const a = await admit(deps, day, at, () => getCachedSpellings(deps.db, r.companyName, day));
  if (!a.ok) {
    const g = await refused(deps, { committeeCode: r.committeeCode, companySlug: "", day }, a.line);
    return { status: "ok", investigationId: null, events: refusal(g, { committeeCode: r.committeeCode, companySlug: "", answer: null, companyLabel: r.companyName }), record: false };
  }
  const found = a.kept ?? (await readSpellings(deps, day, r.companyName, at));
  if (found === null) return { status: "ok", investigationId: null, events: one(FAILED), record: false };
  if (!a.kept) await putCachedSpellings(deps.db, r.companyName, day, found).catch((e: unknown) => console.error(`committee board: keeping the spellings failed (${errorClass(e)})`));
  const question = (body.question ?? "").trim();
  const id = body.investigationId ?? (await createInvestigation(deps.db, deps.owner, { title: question.slice(0, 80), startQuestion: question, personSetting: body.person }));
  if (!a.kept && found.status === "found") await putPrepaid(deps.db, id, day, at).catch((e: unknown) => console.error(`committee board: keeping the build token failed (${errorClass(e)})`));
  const event: EmployersEvent = { type: "committee_employers", committeeCode: r.committeeCode, company: r.companyName, found: choiceOf(r.companyName, found, cycleOf(at)), confirmed: null };
  return { status: "ok", investigationId: id, events: one(event) };
}

/** A resolved company's board from spellings already checked against the server's own list. */
async function resolvedBoard(listed: EmployersEvent, spellings: readonly string[], ctx: { id: string; title: string; person: Person; known: readonly string[]; prepaid?: boolean; clients: ClientAnswer }, deps: CommitteeDeps, at: Date): Promise<AskStart> {
  const company = resolvedCompany(listed.company, spellings, (ctx.clients ?? []).map((c) => c.id));
  const scope = { committeeCode: listed.committeeCode, companySlug: company.slug };
  const g = await gate(deps, keyOf(scope, at), at, ctx.prepaid ? () => takePrepaid(deps.db, ctx.id, easternDay(at)) : undefined);
  if (!g.ok) return { status: "ok", investigationId: ctx.id, events: refusal(g, { ...scope, answer: null, companyLabel: listed.company }), record: false };
  const run: Run = { scope, company, answer: null, person: ctx.person, title: ctx.title, source: g.source, day: easternDay(at), extra: pickedEvent(listed, company.employerSpellings), clients: ctx.clients };
  return { status: "ok", investigationId: ctx.id, events: boardStream(run, deps, ctx.id, ctx.known) };
}

/** The person's pick: checked (bounds, then every spelling on the list this investigation was sent) before anything is read. */
async function pickStep(body: AskBody, r: Resolve, deps: CommitteeDeps, at: Date, known: readonly string[]): Promise<AskStart> {
  const title = (body.question ?? "").trim();
  const id = body.investigationId ?? null;
  const ticked = checkTicked(body.employers ?? []);
  if (!ticked.ok) return plainStart(id, title, ticked.message);
  const listed = id === null ? null : await listedEmployers(deps.db, deps.owner, id, r.committeeCode);
  if (id === null || listed === null || listed.found.status !== "found") return plainStart(id, title, NO_LIST);
  if (listed.company.trim().toLowerCase() !== r.companyName.trim().toLowerCase()) return plainStart(id, title, otherCompany(listed.company, r.companyName));
  const on = new Set(listed.found.spellings.map((s) => s.spelling));
  if (ticked.spellings.some((x) => !on.has(x))) return plainStart(id, title, NOT_LISTED);
  const clients = await clientChoice(deps.db, deps.owner, id, { committeeCode: r.committeeCode, company: listed.company }, undefined); // a saved client answer still holds (067)
  return resolvedBoard(listed, ticked.spellings, { id, title, person: body.person, known, prepaid: true, clients: typeof clients === "string" ? null : clients }, deps, at);
}

async function firstAnswer(body: AskBody, deps: CommitteeDeps, known: readonly string[], at: Date): Promise<AskStart | null> {
  const question = (body.question ?? "").trim();
  const scope = committeeScope(question, deps.companies);
  if (scope === null) return null;
  if (scope.status === "unknown") return plainStart(null, question, NO_COMMITTEE);
  if (scope.status === "unclear") return plainStart(null, question, UNCLEAR);
  if (scope.kind === "needs_resolving") return body.employers === undefined ? resolveStep(body, scope, deps, at) : pickStep(body, scope, deps, at, known);
  const company = companyOf(deps, scope.companySlug);
  if (!company) return null;
  const g = await gate(deps, keyOf(scope, at), at);
  // As a refused charge: nothing made, so nothing saved (a saved board is a saved copy already).
  if (!g.ok) return { status: "ok", investigationId: null, events: refusal(g, { ...scope, answer: null }), record: false };
  const id = body.investigationId ?? (await createInvestigation(deps.db, deps.owner, { title: question.slice(0, 80), startQuestion: question, personSetting: body.person }));
  return { status: "ok", investigationId: id, events: boardStream({ scope, company, answer: null, person: body.person, title: question, source: g.source, day: easternDay(at) }, deps, id, known) };
}

/** The board's answer to this request, or null when the request is not the board's (the model's path then runs as before). */
export async function committeeAsk(body: AskBody, deps: CommitteeDeps, known: readonly string[]): Promise<AskStart | null> {
  const at = deps.now?.() ?? new Date();
  if (body.kind === "first_answer") return firstAnswer(body, deps, known, at);
  const node = body.nodeId ?? "";
  if (!node.startsWith("committee:") && !node.startsWith("member:")) return null;
  if (!known.includes(node)) return { status: "bad_node" };
  const id = body.investigationId as string; // parseBody requires one for a panel, and ask() has checked it is this owner's
  const member = node.startsWith("member:");
  const code = node.slice("committee:".length);
  const title = member ? "Committee member" : (committeeName(code) ?? code);
  // The company is the investigation's own question's: a box press never names one.
  const start = committeeScope((await startQuestionOf(deps.db, id)) ?? "", deps.companies);
  if (start?.status !== "ok") return { status: "ok", investigationId: id, events: plainAnswer(title, NOT_BOARD) };
  if (member) return { status: "ok", investigationId: id, events: plainAnswer(title, MEMBER) };
  if (start.kind === "needs_resolving") {
    const picked = await pickedEmployers(deps.db, deps.owner, id, code);
    if (!picked) return plainStart(id, title, PICK_FIRST);
    const clients = await clientChoice(deps.db, deps.owner, id, { committeeCode: code, company: picked.company }, body.clients); // checked before anything is charged or read
    return typeof clients === "string" ? plainStart(id, title, clients) : resolvedBoard(picked, picked.confirmed, { id, title, person: body.person, known, clients }, deps, at);
  }
  const company = companyOf(deps, start.companySlug);
  if (!company) return { status: "ok", investigationId: id, events: plainAnswer(title, NOT_BOARD) };
  const answer = answerOf((await savedAnswer(deps, id, code)) ?? body.pacAnswer);
  const scope: CommitteeQuestion = { committeeCode: code, companySlug: start.companySlug };
  const g = await gate(deps, keyOf(scope, at), at);
  // A refusal is not saved in the log (decision 065): it can be repeated at no cost, and the saved board alone is ~160 KB.
  if (!g.ok) return { status: "ok", investigationId: id, events: refusal(g, { ...scope, answer: answer === null ? null : answer ? "yes" : "no" }), record: false };
  return { status: "ok", investigationId: id, events: boardStream({ scope, company, answer, person: body.person, title, source: g.source, day: easternDay(at) }, deps, id, known) };
}
