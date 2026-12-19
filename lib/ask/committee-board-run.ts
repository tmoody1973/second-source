// The committee board's request path (Task 8, decision 063). A committee-and-company question, or a press on a committee box,
// is answered by the server from records with NO model call, on the same NDJSON events a first answer sends: the map (checked by
// checkStream with the checks committeeMapChecks gives for these very lines, decision 062's trust boundary), a note when members
// are held back, the board, the PAC question, done. Nothing is charged: no model runs (Task 9 adds the live-board limits).
// The money is always read with the company's candidate PAC, so the read never depends on the person's answer; the answer only
// decides what is shown (rule 3). The answer travels with the request and is kept in the saved log (`committee_confirm`).
import type { Db } from "@/lib/db/client";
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
import type { AskStart } from "./run";

/** The two reads behind a board: live by default (FEC and lda.gov), recorded in tests. */
export type CommitteeReads = { money: (q: CommitteeMoneyQuery) => Promise<CommitteeMoney>; evidence: (co: ConfirmedCompany) => Promise<PacEvidence | null> };
const LIVE: CommitteeReads = { money: (q) => committeeMoney(q), evidence: (co) => pacEvidence(co) };
export type CommitteeDeps = { db: Db; owner: string; signal: AbortSignal; reads?: Partial<CommitteeReads> };

type Run = { scope: CommitteeQuestion; answer: PacAnswer; person: Person; title: string };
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

/** Every piece of the answer, built before anything is sent: a read or a builder that throws gives null, never part of a board. */
async function build(run: Run, reads: CommitteeReads): Promise<Built | null> {
  const company = companyBySlug(run.scope.companySlug);
  const candidate = company?.candidatePac;
  if (!company || !candidate) return null;
  try {
    const { clientName, clientNames, employerSpellings } = company;
    const q: CommitteeMoneyQuery = { committeeCode: run.scope.committeeCode, company: { clientName, clientNames, employerSpellings, pacCommitteeId: candidate.committeeId }, since: boardSince(new Date()) };
    const [money, evidence] = await Promise.all([reads.money(q), reads.evidence(company)]);
    if (!evidence) return null;
    const pac = { evidence, confirmed: run.answer };
    const board = committeeBoardStatement(committeeBoard({ money, company, pac, plain: plainFor(run.person) }));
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
    console.error(`committee board: building the answer failed (${errorClass(e)})`);
    return null;
  }
}

async function* boardEvents(run: Run, deps: CommitteeDeps, existing: ReadonlySet<string>): AsyncGenerator<StreamEvent> {
  if (deps.signal.aborted) return;
  const built = await build(run, { ...LIVE, ...deps.reads });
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
  if (!deps.signal.aborted) yield done(t0, first);
}

const answerOf = (a: "yes" | "no" | null | undefined): PacAnswer => (a == null ? null : a === "yes");

/** The first yes or no saved in this investigation's log for this committee (decision 063): it wins over any later answer, so two
 *  tabs or a hand-built request can never show a board and a map that disagree. null when none is saved yet. */
async function savedAnswer(deps: CommitteeDeps, investigationId: string, code: string): Promise<"yes" | "no" | null> {
  const log = await readLog(deps.db, deps.owner, investigationId);
  const events = (log?.segments ?? []).flatMap((s) => s.events);
  const first = events.find((e) => e.type === "committee_confirm" && e.committeeCode === code && e.answer !== null);
  return first?.type === "committee_confirm" ? first.answer : null;
}

/** The board's answer to this request, or null when the request is not the board's (the model's path then runs as before). */
export async function committeeAsk(body: AskBody, deps: CommitteeDeps, known: readonly string[]): Promise<AskStart | null> {
  if (body.kind === "first_answer") {
    const question = (body.question ?? "").trim();
    const scope = committeeScope(question);
    if (scope === null) return null;
    if (scope.status === "unknown") return { status: "ok", investigationId: null, events: plainAnswer(question) };
    const id = body.investigationId ?? (await createInvestigation(deps.db, deps.owner, { title: question.slice(0, 80), startQuestion: question, personSetting: body.person }));
    return { status: "ok", investigationId: id, events: boardStream({ scope, answer: null, person: body.person, title: question }, deps, id, known) };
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
  const run: Run = { scope: { committeeCode: code, companySlug: start.companySlug }, answer, person: body.person, title };
  return { status: "ok", investigationId: id, events: boardStream(run, deps, id, known) };
}
