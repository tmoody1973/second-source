// The ask pipeline (decision 017): charge, find or make the investigation, take the model's reply, and let the browser see only
// what the server has checked against filed records. A reply that breaks lang-core's schema is repaired once; one that was cut
// off is not. The checked map is saved at the end, and every stream ends with `done`.
import { recordBacking } from "@/lib/map/backing";
import type { OpenUIError } from "@openuidev/lang-core";
import type { Db } from "@/lib/db/client";
import { FIRST_ANSWER_MAX_NEW_NODES, TAP_MAX_NEW_NODES } from "@/lib/openui/caps";
import { libraryForPrompt } from "@/lib/openui/prompt-library";
import { charge, easternDay, reserveCents, settle, type Who } from "@/lib/limits/spend";
import { spendMeter } from "@/lib/limits/meter";
import { checkStream } from "@/lib/map/check-stream";
import { billNodeId, billRecordRef, missingBillStatements, rankedStatements, similarNameStatements } from "@/lib/map/bill-node";
import type { FactRow } from "@/lib/panel/facts";
import type { RecordRef } from "@/lib/domain";
import type { CongressBill } from "@/lib/sources/congress";
import { billLabel, billTitles, namesNumberAndTitle, type BillRef, type LdaFiling } from "@/lib/sources/lda";
import { stripProse } from "@/lib/map/prose";
import { getRecords } from "@/lib/records/cache";
import type { ToolSources } from "@/lib/agent/tools";
import { nodeRecords, type NodeRecords } from "@/lib/map/tap-context";
import type { RepairRequest } from "@/lib/model/autofix";
import type { Activity, StreamEvent } from "@/lib/stream/events";
import type { BillLobbying } from "@/lib/bill/card";
import { rankForMap, type MapRecord } from "@/lib/bill/rank";
import { sideChannel, withSide, type SideChannel } from "@/lib/stream/side";
import type { AskBody } from "./body";
import { leadIdsFor } from "../agent/lead-tools";
import { recordLeadHunts } from "../leads/hunts";
import { missingDroppedLeads, vetPanelStatement } from "./leads";
import { mapRowOf } from "./map-rows";
import { createInvestigation, existingNodes, persistMap, type MapLinkRow, type MapNodeRow } from "./persist";
import { cutOffReason, type CutOffReason, type SessionFn, type SessionRequest } from "./session";
import { droppedForErrors, panelErrors, replyErrors, touchesPanel } from "./validate";
import { billScope, scopeEvent, type BillScope } from "./bill-scope";
import { getBillTool } from "../agent/tools";
import type { BillLoader, BillStages, CardStages } from "@/lib/bill/load";
import { streamCard, type CardStream } from "./card-stream";
import { coverageLine, onceScrubber, scrubProseCounts, type Read } from "./prose-counts";
import { plainFor } from "@/lib/openui/persons-core";
import { ModelPaused } from "@/lib/model/paused";
import { onWait, type WaitListener } from "@/lib/sources/http";
import { committeeAsk, type CommitteeReads, type FallbackBoard } from "./committee-board-run";
import type { ConfirmedCompany } from "@/lib/money/companies";

/** `session` answers a first answer (the eve agent); `panelSession` a panel, from the node's records (decision 020). */
/** `loadBill`: the bill card's reads (lib/bill/load.ts); a bill question's first answer opens its panel with the card. */
export type LdaWaitListener = (fn: WaitListener) => () => void;
export type AskDeps = { db: Db; who: Who; session: SessionFn; panelSession: SessionFn; sources?: ToolSources; repair: (req: RepairRequest) => Promise<string>; signal: AbortSignal; loadBill?: BillLoader; billStages?: BillStages;
  /** How long from the question a first answer whose model could not answer waits for its bill's count, to draw the map from
   *  it (Job D). Default RECORDS_WAIT_MS. */
  recordsWaitMs?: number;
  /** Hears each wait lda.gov asks for (lib/sources/http.ts onWait); returns the way to stop. A panel request tells the browser. */
  onLdaWait?: LdaWaitListener;
  /** The committee board's reads (lib/ask/committee-board-run.ts): live FEC and lda.gov by default, recorded in tests. */
  committeeReads?: Partial<CommitteeReads>;
  /** The committee board's clock (its cache day and the live boards' hour, decision 064): the real one by default. */
  now?: () => Date;
  /** The saved board a refused committee board shows (Task 10); none by default. */
  fallbackBoard?: FallbackBoard;
  /** The companies set up for the committee board: lib/money/companies.ts by default. Tests pass [] to send a company through
   *  the resolver (decision 066). */
  committeeCompanies?: readonly ConfirmedCompany[] };
export type AskStart =
  | { status: "not_found" }
  | { status: "bad_node" }
  /** `record: false`: a refusal (decision 065), never saved in the investigation's log, so repeating one cannot grow it. */
  | { status: "ok"; investigationId: string | null; events: AsyncGenerator<StreamEvent>; record?: false };

type Clock = { t0: number; firstStatementsMs: number | null };
const since = (c: Clock): number => Math.round(performance.now() - c.t0);
/** `read`: what the searches returned (activity), for the coverage line. `scrub`: a first answer's prose counts go (prose-counts.ts). */
/** `ranked`: a bill question's ranked client records (lib/bill/rank.ts), from the agent's bill search or the records map. */
type Ranked = { ids: ReadonlySet<string>; clients: number; records?: readonly MapRecord[]; bill?: { label: string; title: string | null } };
type Tally = { read: Read; ranked?: Ranked; scrub?: (statement: string) => string | null; investigationId?: string; only?: ReadonlySet<string>; figures?: ReadonlyMap<string, string>; card?: CardStream; modelPanel?: true; pins?: ReadonlyMap<string, string>; hunted: Map<string, readonly string[]>; perCall: Map<string, ReadonlySet<string>>; nodes: Map<string, MapNodeRow>; links: MapLinkRow[]; panel: string[]; dropped: Set<string>; added: number };
const owner = (who: Who): string => `${who.kind}:${who.id}`;

async function* single(...events: StreamEvent[]): AsyncGenerator<StreamEvent> {
  yield* events;
}

export async function ask(body: AskBody, deps: AskDeps): Promise<AskStart> {
  const clock: Clock = { t0: performance.now(), firstStatementsMs: null };
  // Whose investigation this is is settled before anything is charged.
  let known: readonly string[] = [];
  if (body.investigationId) {
    const have = await existingNodes(deps.db, owner(deps.who), body.investigationId);
    if (have === null) return { status: "not_found" };
    known = have;
  }
  // The committee board (decisions 063 and 064): written by the server from records, with no model call; it counts a reply on
  // the person's allowance and, when it reads the sources, one of the app's live boards an hour.
  const board = await committeeAsk(body, { db: deps.db, owner: owner(deps.who), who: deps.who, signal: deps.signal, reads: deps.committeeReads, now: deps.now, fallbackBoard: deps.fallbackBoard, companies: deps.committeeCompanies }, known);
  if (board) return board;
  let records: NodeRecords | undefined;
  if (body.kind === "panel") {
    const gate = await panelRecords(body, deps, known, clock);
    if ("start" in gate) return gate.start;
    records = gate.records;
  }
  const day = easternDay(); // a refund goes back to the day charged
  const paid = await charge(deps.db, deps.who, body.kind, day);
  if (!paid.ok) return { status: "ok", investigationId: null, events: single({ type: "limit", reason: paid.reason, message: paid.message }, done(clock)) };
  let investigationId: string;
  if (body.investigationId) {
    investigationId = body.investigationId;
  } else {
    const q = (body.question ?? "").trim();
    investigationId = await createInvestigation(deps.db, owner(deps.who), { title: q.slice(0, 80) || "Untitled", startQuestion: q, personSetting: body.person });
  }
  return { status: "ok", investigationId, events: stream(body, deps, investigationId, known, clock, records, day) };
}

const done = (c: Clock): StreamEvent => ({ type: "done", timings: { firstStatementsMs: c.firstStatementsMs, totalMs: since(c) } });

/** A panel's node and records, settled before the charge: a panel that cannot call the model costs nothing (as a tap, Task 18). */
async function panelRecords(body: AskBody, deps: AskDeps, known: readonly string[], clock: Clock): Promise<{ records: NodeRecords } | { start: AskStart }> {
  const node = body.nodeId as string; // parseBody requires it, and an investigation, for a panel
  if (!known.includes(node)) return { start: { status: "bad_node" } };
  const now = (events: StreamEvent[]) => ({ start: { status: "ok" as const, investigationId: body.investigationId ?? null, events: single(...events, done(clock)) } });
  const t = performance.now();
  let records: NodeRecords;
  try {
    records = await nodeRecords(deps.db, node, { sources: deps.sources });
  } catch (e) {
    console.error(`ask: reading the panel's records failed (${errorClass(e)})`);
    return now([{ type: "error", message: "The answer could not be completed. Try again." }]);
  }
  console.info(`panel: records ${Math.round(performance.now() - t)} ms (${records.status}, ${records.records.length} sent)`); // numbers only
  if (records.status === "could_not_check") return now([{ type: "could_not_check", source: records.source, ...(records.retryAfterSec !== undefined ? { retryAfterSec: records.retryAfterSec } : {}) }]);
  if (records.status === "none") return now([{ type: "no_records", source: records.source }]);
  return { records };
}

async function* stream(body: AskBody, deps: AskDeps, investigationId: string, known: readonly string[], clock: Clock, records: NodeRecords | undefined, day: string): AsyncGenerator<StreamEvent> {
  // A bill question's Congress, from the question alone (the owner's S. 1367 bug): the agent is told it, the screen says it.
  const scope: BillScope | null = body.kind === "first_answer" ? billScope(body.question ?? "", new Date()) : null;
  const tally: Tally = { read: { filings: 0, truncated: false, hunted: null }, investigationId, ...(scope ? { only: new Set(scope.ids) } : {}), hunted: new Map(), perCall: new Map(), nodes: new Map(), links: [], panel: [], dropped: new Set(), added: 0 };
  // The agent's tool calls and model steps, sent as they happen while the reply is still being written (Task 29).
  const side: SideChannel<StreamEvent> = sideChannel();
  const maxNew = body.kind === "first_answer" ? FIRST_ANSWER_MAX_NEW_NODES : TAP_MAX_NEW_NODES;
  // A panel answer's prose loses a count the model wrote too, with no coverage line: its figures are the server's (rules review I5).
  tally.scrub = body.kind === "first_answer" ? onceScrubber(() => coverageLine(tally.read, plainFor(body.person))) : (s) => scrubProseCounts(s, "");
  const bills: BillRef[] = []; // the bills the agent looked up, for the asked bill's box
  // What AI Gateway priced this turn's model answers at: topped up past the reserve while the caps allow, settled at the end (C1).
  const meter = spendMeter(deps.db, deps.who, body.kind, day);
  let answered = false; // the model sent its first word: from then on the call is charged, whatever happens after
  let unanswered = false; // refused or failed before its first word: refunded unless the person left (Job D, I1)
  const openModels = new Set<string>(); // model steps still running, closed if the model fails (Job D)
  // lda.gov holds every request for the seconds it asked: a panel says so, with that number only (a first answer's card does already).
  const stopWait = body.kind === "panel" ? (deps.onLdaWait ?? ((fn) => onWait("lda", fn)))((waitSec, asked) => side.push(asked ? { type: "source_wait", source: "lda", asked: true, waitSec } : { type: "source_wait", source: "lda", asked: false })) : () => undefined;
  deps.signal.addEventListener("abort", stopWait, { once: true }); // the person left: a pending await must not keep the listener (review I3)
  try {
    if (scope) yield scopeEvent(scope);
    const session = body.kind === "panel" ? deps.panelSession : deps.session;
    const onHunts = (id: string, uuids: readonly string[] | null) => { if (uuids === null) tally.hunted.delete(id); else tally.hunted.set(id, uuids); };
    const onFigures = (byName: ReadonlyMap<string, string>) => { tally.figures = byName; };
    const onRows: SessionRequest["onRows"] = (r) => side.push({ type: "panel_rows", ...r });
    const onActivity: SessionRequest["onActivity"] = (a) => {
      if (a.step === "model") {
        if (a.state === "running") openModels.add(a.id);
        else openModels.delete(a.id);
      }
      tally.read = readFrom(tally.read, a);
      if (a.ranked && body.kind === "first_answer" && tally.ranked === undefined) tally.ranked = { ...a.ranked, ids: new Set(a.ranked.ids) };
      side.push({ type: "activity", atMs: since(clock), ...a });
    };
    // A bill question's card is read while the agent works (the question's bill, else the first it looks up), and opens the panel.
    const startCard = (b: BillRef) => {
      if (body.kind !== "first_answer" || tally.card !== undefined) return;
      const nodeId = `bill:${b.type}${b.number}-${b.congress}`;
      const stages = cardStages(deps, nodeId);
      if (!stages) return;
      tally.card = streamCard({
        nodeId, label: billLabel(b), title: body.question ?? billLabel(b), stages, at: () => since(clock),
        send: (e) => {
          if (e.type === "statements" && !SERVER_HEAD.test(e.text)) note(tally, e);
          side.push(e);
        },
        pin: (name, text) => { tally.pins = new Map([...(tally.pins ?? []), [name, text]]); },
        modelStarted: () => tally.modelPanel === true,
      });
    };
    if (scope?.bills[0]) startCard(scope.bills[0]);
    const onBill = (b: BillRef) => {
      bills.push(b);
      startCard(b);
    };
    const onUsage = (usd: number) => meter.onUsage(usd);
    const signal = AbortSignal.any([deps.signal, meter.signal]); // the person left, or a cap would be crossed
    const reply = session({ kind: body.kind, person: body.person, question: body.question, nodeId: body.nodeId, existingNodeIds: known, billScope: scope, signal, onHunts, records, onFigures, onRows, onActivity, onBill, onUsage });
    const first = yield* pass(tally, deps, heard(reply, () => (answered = true)), new Set(known), maxNew, clock, side);
    if (first.cutOff && !answered) unanswered = true;
    if (first.cutOff) console.warn(`ask: the reply was cut off (${first.cutOff})`); // the empty S. 1367 map left no line in the log
    if (body.kind === "first_answer") yield* finishMap(tally, deps, side, openModels, first.cutOff ? "The model's reply was cut off" : null, scope?.bills ?? bills, known, clock);
    if (first.cutOff) {
      yield { type: "reply_cut_off", reason: first.cutOff }; // already-checked statements stay; nothing is sent to repair
    } else if (first.reply.trim() === "") {
      yield { type: "error", message: "The answer came back empty. Try again." };
    } else {
      const reply = stripProse(first.reply); // narration never reaches lang-core, so it cannot hide a real error
      const errors = replyErrors(body.kind, body.person, reply);
      let finalPanel = tally.panel;
      if (touchesPanel(errors)) finalPanel = yield* repairOnce(body, deps, tally, reply, known, maxNew, clock);
      for (const e of droppedForErrors(panelErrors(body.person, finalPanel), tally.dropped)) yield e;
    }
    // Rule 6 (rules review I7): a dropped lead the model left out is still shown, from the lead store.
    for (const text of await missingDroppedLeads(deps.db, tally.panel, await suppliedLeads(deps.db, tally), tally.investigationId)) {
      const e: StreamEvent = { type: "statements", target: "panel", text };
      note(tally, e);
      yield e;
    }
  } catch (e) {
    if (!answered) unanswered = true;
    const paused = e instanceof ModelPaused;
    // The cause is not sent on: it could name a path or carry a header. The log line has the class only.
    console.error(paused ? "ask: AI Gateway refused the model call (credit or key)" : `ask: stream failed (${errorClass(e)})`);
    // The bill card's filings are free: they still reach the screen, and an empty map is drawn from them (Jobs C and D).
    if (body.kind === "first_answer") yield* finishMap(tally, deps, side, openModels, paused ? "Live answers are paused" : "The model could not answer", scope?.bills ?? bills, known, clock);
    yield paused ? { type: "model_paused" } : { type: "error", message: "The answer could not be completed. Try again." };
  } finally {
    stopWait();
    try {
      // Security review I1: a person who leaves, or a call the caps stopped, is never refunded: what ran was billed.
      const left = deps.signal.aborted || meter.signal.aborted;
      await meter.settle({ refundable: unanswered && !left, aborted: left });
    } catch (e) {
      console.error(`ask: settling the turn's cost failed (${errorClass(e)})`);
    }
    try {
      await persistMap(deps.db, investigationId, [...tally.nodes.values()], tally.links);
    } catch (e) {
      console.error(`ask: saving the map failed (${errorClass(e)})`); // the stream ends anyway; the next load shows what was saved
    }
    try {
      await recordHunts(deps.db, investigationId, tally);
    } catch (e) {
      console.error(`ask: saving the hunts failed (${errorClass(e)})`); // its leads' checks then cannot be written from this investigation
    }
  }
  for (const s of side.drain()) yield s; // a count that landed after the reply ended
  for (const e of tally.card?.finish() ?? []) {
    note(tally, e);
    yield e;
  }
  yield done(clock);
}

/** Each run_hunts call that ran, kept with this investigation: the leads it raised and the filings it hunted over (finding 5). */
async function recordHunts(db: Db, investigationId: string, t: Tally): Promise<void> {
  for (const [id, uuids] of t.hunted) await recordLeadHunts(db, investigationId, await callLeads(db, t, id, uuids), uuids);
}

/** The lead ids one run_hunts call raises, worked out once per call. */
async function callLeads(db: Db, t: Tally, id: string, uuids: readonly string[]): Promise<ReadonlySet<string>> {
  const known = t.perCall.get(id);
  if (known !== undefined) return known;
  const ids = await leadIdsFor(db, uuids);
  t.perCall.set(id, ids);
  return ids;
}

/** The lead ids this request's run_hunts calls raise: the union of each call over its own filings (the hunts compare filings within a call). */
async function suppliedLeads(db: Db, t: Tally): Promise<ReadonlySet<string>> {
  const out = new Set<string>();
  for (const [id, uuids] of t.hunted) (await callLeads(db, t, id, uuids)).forEach((l) => out.add(l));
  return out;
}

// The server's own panel head, sent with the card before the model writes; the model's Panel replaces it (the last root wins).
const SERVER_HEAD = /^panel = Panel\(/;

/** The card's two reads: staged when the route gives them, else both at once from the loader (a tap panel's, and tests'). */
function cardStages(deps: AskDeps, nodeId: string): CardStages | null {
  if (deps.billStages) return deps.billStages(nodeId);
  if (!deps.loadBill) return null;
  const both = deps.loadBill(nodeId).then((x) => {
    if (!x) throw new Error("not a bill node");
    return x;
  });
  return { bill: both.then((x) => x.bill), lobbying: both.then((x) => x.lobbying) };
}

/** The coverage line's facts: every search's filings and the filings the hunts ran over, as the activity reported them. */
function readFrom(r: Read, a: Activity): Read {
  if (a.state !== "done") return r;
  if (a.step === "search_lobbying") {
    const posted = a.posted && r.posted ? { from: [a.posted.from, r.posted.from].sort()[0] as string, to: [a.posted.to, r.posted.to].sort()[1] as string } : (a.posted ?? r.posted);
    return { ...r, filings: r.filings + (a.count ?? 0), truncated: r.truncated || a.truncated === true, ...(r.busy || a.busy === true ? { busy: true } : {}), ...(posted ? { posted } : {}) };
  }
  if ((a.step === "hunts" || a.step === "run_hunts") && a.hunted !== undefined) return { ...r, hunted: (r.hunted ?? 0) + a.hunted };
  return r;
}

const errorClass = (e: unknown): string => (e instanceof Error ? e.constructor.name : typeof e);

/** The model's reply as it comes, calling `onWord` at its first text that is not blank: an answer has begun to reach the person. */
async function* heard(source: AsyncIterable<string>, onWord: () => void): AsyncGenerator<string> {
  let said = false;
  for await (const chunk of source) {
    if (!said && chunk.trim() !== "") {
      said = true;
      onWord();
    }
    yield chunk;
  }
}

type PassResult = { reply: string; cutOff: CutOffReason | null };

/** Pipes one reply through checkStream and vets what comes out. Notes in `t` what was let through. */
async function* pass(t: Tally, deps: AskDeps, source: AsyncIterable<string>, existing: ReadonlySet<string>, maxNew: number, clock: Clock, side: SideChannel<StreamEvent> = sideChannel()): AsyncGenerator<StreamEvent, PassResult> {
  let reply = "";
  let cutOff: CutOffReason | null = null;
  async function* tee(): AsyncGenerator<string> {
    try {
      for await (const chunk of source) {
        reply += chunk;
        yield chunk;
      }
    } catch (e) {
      cutOff = cutOffReason(e);
      if (cutOff === null) throw e;
    }
  }
  const lookup = (refs: Parameters<typeof getRecords>[1]) => getRecords(deps.db, refs);
  for await (const x of withSide(checkStream(tee(), { lookup, backing: recordBacking(deps.db), maxNewNodes: maxNew, existingNodeIds: existing, ...(t.only ? { onlyBills: t.only } : {}), onlyClients: () => t.ranked?.ids ?? null, nodeFacts: (id) => t.ranked?.records?.find((r) => `client:${r.id}` === id) ?? null }), side)) {
    if ("side" in x) {
      yield x.side;
      continue;
    }
    const e = x.main;
    if (e.type === "statements" && e.target === "panel" && t.modelPanel === undefined) {
      t.modelPanel = true;
      if (t.card) {
        await t.card.first; // the facts are sent and pinned before the model's first panel statement
        for (const s of side.drain()) yield s;
      }
    }
    let out = e.type === "statements" && e.target === "panel" ? await vetPanelStatement(deps.db, e.text, await suppliedLeads(deps.db, t), t.figures, t.investigationId, t.pins) : e;
    if (out.type === "statements" && out.target === "panel" && t.scrub && !serverWrote(t, out.text)) {
      const text = t.scrub(out.text); // a first answer's prose never states a count the model wrote (the owner's ruling)
      if (text === null) continue;
      out = { ...out, text };
    }
    note(t, out);
    if (out.type === "statements" && clock.firstStatementsMs === null) clock.firstStatementsMs = since(clock);
    yield out;
  }
  return { reply, cutOff };
}

/** A statement the server wrote itself (a tap panel's figures and summary, a bill's pinned card): its numbers are the server's. */
const serverWrote = (t: Tally, text: string): boolean => [...(t.figures?.values() ?? []), ...(t.pins?.values() ?? [])].includes(text);

function note(t: Tally, e: StreamEvent): void {
  if (e.type === "statement_dropped") t.dropped.add(e.name);
  if (e.type !== "statements") return;
  if (e.target === "panel") {
    t.panel.push(e.text);
    return;
  }
  const { node, link } = mapRowOf(e);
  if (node) {
    t.nodes.set(node.id, node);
    t.added += 1;
  }
  if (link) t.links.push(link);
}

/** The asked bill (the question's, else the first the agent looked up), added from its record when the model left its box out (Task 24b, rule 2).
 *  `refs`: the forms its lines come from; by default the solid lines already drawn (the records map gives each ranked client's newest form). */
async function* askedBill(t: Tally, deps: AskDeps, bills: readonly BillRef[], known: readonly string[], clock: Clock, refs?: readonly RecordRef[]): AsyncGenerator<StreamEvent> {
  const bill = bills[0]; // ponytail: the first bill is the asked-about one; a question about two bills gets only the first
  if (!bill) return;
  const nodeIds = new Set([...known, ...t.nodes.keys()]);
  const solidRefs = refs ?? t.links.flatMap((l) => (l.tier === "ground_truth" && l.recordRef ? [l.recordRef as RecordRef] : []));
  const record = await billRecord(deps, bill);
  const records = await getRecords(deps.db, solidRefs);
  const text = missingBillStatements(bill, record, { nodeIds, solidRefs }, records);
  // The bill is the server's box, not the model's: it has its own allowance of one past the model's cap.
  if (text !== "") yield* pass(t, deps, (async function* () { yield text; })(), nodeIds, 1, clock);
}

/** The bill's own Congress.gov record. The agent may have looked up another Congress's bill of the same number: the asked one is
 *  fetched here (cached). */
async function billRecord(deps: AskDeps, bill: BillRef): Promise<CongressBill | null> {
  if (deps.sources && (await getRecords(deps.db, [billRecordRef(bill)])).size === 0) await getBillTool(bill, { db: deps.db, sources: deps.sources });
  const r = (await getRecords(deps.db, [billRecordRef(bill)])).get(billRecordRef(bill));
  return r?.source === "congress" ? (r.payload as CongressBill) : null;
}

const once = (text: string) => (async function* () { yield text; })();
const asApp = async function* (g: AsyncGenerator<StreamEvent, unknown>): AsyncGenerator<StreamEvent> {
  for await (const e of g) yield e.type === "statements" ? { ...e, by: "app" as const } : e;
};

/**
 * A first answer's map, completed by the server from the ranked records (rulings 3 and 4, 2026-12-18; decision 038). Each ranked
 * record the model left out gets its box, the outside firm on its newest form naming the bill gets a box with the hired line
 * from that form (also for records the model drew without one), each its lobbied_on line (the ranked set is already held to
 * MAP_ORG_CAP organizations; firms are not counted); then the asked
 * bill if it is missing (askedBill), with lines from the solid forms and the ranked records' forms. Every one of these goes
 * through checkStream like the model's. Last, drawn records of one name family are joined by a dashed similar-name line, the app's
 * alone (checkStream drops any same_as the model writes): never solid, never one box (rule 3).
 */
async function* completeMap(t: Tally, deps: AskDeps, bills: readonly BillRef[], known: readonly string[], clock: Clock): AsyncGenerator<StreamEvent> {
  const onMap = () => new Set([...known, ...t.nodes.keys()]);
  const linked = () => new Set(t.links.map((l) => `${l.from}|${l.to}`));
  const records = t.ranked?.records ?? [];
  const bill = bills[0];
  if (records.length > 0 && bill) {
    const text = rankedStatements(records, onMap(), linked(), billNodeId(bill));
    if (text !== "") yield* asApp(pass(t, deps, once(text), onMap(), records.length * 2, clock)); // each record's box and its firm's
  }
  const solid = t.links.flatMap((l) => (l.tier === "ground_truth" && l.recordRef ? [l.recordRef as RecordRef] : []));
  const drawnRefs = records.filter((r) => t.nodes.has(`client:${r.id}`)).map((r) => r.ref);
  yield* asApp(askedBill(t, deps, bills, known, clock, [...new Set([...solid, ...drawnRefs])]));
  for (const text of similarNameStatements(records, onMap(), linked())) {
    const e: StreamEvent = { type: "statements", target: "map", text, by: "app" };
    note(t, e);
    yield e;
  }
}

/**
 * A first answer's map once the reply is over, however it ended: normally, cut off, or failed (the owner's S. 1367 run, decision
 * 040). A map the model started is completed (completeMap). With no box drawn, the search's ranked records are drawn at once, and
 * failing those the card's count is waited for (fromRecords): either way the map is the app's, tagged records_map. `why` is null
 * on a normal end, else what the work log says stopped the model.
 */
async function* finishMap(t: Tally, deps: AskDeps, side: SideChannel<StreamEvent>, openModels: ReadonlySet<string>, why: string | null, bills: readonly BillRef[], known: readonly string[], clock: Clock): AsyncGenerator<StreamEvent> {
  const drewNone = t.nodes.size === 0;
  if (drewNone && !t.ranked?.records?.length) {
    yield* fromRecords(t, deps, side, openModels, why ?? "The model drew no map", bills, known, clock);
    return;
  }
  try {
    yield* completeMap(t, deps, bills, known, clock);
  } catch (e) {
    // Never rethrown (quality review 4): after a full reply, the answer stands and its checks still run; after a failed one, its
    // own notice comes. Either way the map keeps what was drawn and finishMap runs once.
    console.error(`ask: completing the map failed (${errorClass(e)})`);
  }
  if (drewNone && t.nodes.size > 0 && t.ranked) {
    const shown = (t.ranked.records ?? []).filter((r) => t.nodes.has(`client:${r.id}`)).length;
    yield { type: "records_map", drawn: t.nodes.size, notDrawn: t.ranked.clients - shown };
  }
  const r = rankedEvent(t);
  if (r) yield r;
}

/** Which of the ranked records the map shows, in rank order, and how many client records on the forms it does not. */
function rankedEvent(t: Tally): StreamEvent | null {
  const r = t.ranked;
  if (!r) return null;
  const order = (r.records?.map((x) => `client:${x.id}`) ?? [...r.ids]).filter((id) => t.nodes.has(id));
  if (order.length === 0) return null;
  // others: client records on the forms outside the ranked set; the ranked ones not drawn are the "shown of of" part (rules I6).
  return { type: "ranked", shown: order.length, of: r.ids.size, others: Math.max(0, r.clients - r.ids.size), order, ...(r.bill ? { bill: r.bill } : {}) };
}

/** How long from the question a first answer whose model could not answer waits for its bill's count: the route allows 300 s,
 * and the rest is for drawing the map, saving it and ending the stream (Job D). */
const RECORDS_WAIT_MS = 270_000;

/**
 * The model drew no box and its search ranked nothing (Job D; decision 040): the bill's count is waited for past the card's own
 * 60 s, up to RECORDS_WAIT_MS from the question or until the person leaves, and the map is then drawn from its rows (recordsMap).
 * While it waits, the model's steps are closed and a records_map row says why (`detail`) and what for; the count's row says
 * lda.gov's waits.
 */
async function* fromRecords(t: Tally, deps: AskDeps, side: SideChannel<StreamEvent>, openModels: ReadonlySet<string>, detail: string, bills: readonly BillRef[], known: readonly string[], clock: Clock): AsyncGenerator<StreamEvent> {
  const card = t.card;
  if (!card) return;
  const row = (state: Activity["state"], count?: number, cause?: Activity["cause"]): StreamEvent => ({ type: "activity", atMs: since(clock), id: "records_map", step: "records_map", state, detail, ...(count !== undefined ? { count } : {}), ...(cause ? { cause } : {}) });
  for (const id of openModels) yield { type: "activity", atMs: since(clock), id, step: "model", state: "failed" };
  yield row("running");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, Math.max(0, (deps.recordsWaitMs ?? RECORDS_WAIT_MS) - since(clock)));
    deps.signal.addEventListener("abort", () => resolve(), { once: true });
  });
  const got: { l: BillLobbying | null } = { l: null };
  try {
    // ponytail: a generator with no values, so withSide sends the count's rows and lda.gov's waits as they come while it waits.
    for await (const x of withSide((async function* () { got.l = await card.keepCounting(stop); })(), side)) if ("side" in x) yield x.side;
  } finally {
    clearTimeout(timer);
  }
  const counted = got.l;
  if (counted?.status !== "ok") {
    yield row("could_not_check", undefined, counted?.reason === "rate_limited" ? "rate_limited" : counted?.reason === "could_not_check" ? "server_error" : counted === null || counted.reason === "late" || counted.reason === "counting" ? "timeout" : undefined);
    return;
  }
  let drawn = 0;
  try {
    for await (const e of recordsMap(t, deps, counted.rows, bills, known, clock)) {
      if (e.type === "records_map") drawn = e.drawn;
      yield e;
    }
  } catch (m) {
    console.error(`ask: drawing the map from the records failed (${errorClass(m)})`);
    yield row("could_not_check", undefined, "failed"); // a failure is never "no records found" (rules review I3)
    return;
  }
  // "No records found" only when the count found none; records that drew no box say "nothing drawn" (rules review I3).
  yield drawn > 0 ? row("done", drawn) : counted.rows.length === 0 ? row("none") : row("done", 0);
}

/**
 * The model could not answer and the map is empty (Job C; rulings 1 to 4): the card's rows ranked as the agent's bill search ranks
 * them (rankForMap: forms naming the bill and a title in one activity, then forms naming it, in name families, to MAP_ORG_CAP organizations),
 * drawn by completeMap through the same checks as the model's statements. Every statement is the app's. Says how many boxes were
 * drawn and how many client records on the forms were not.
 */
async function* recordsMap(t: Tally, deps: AskDeps, rows: readonly FactRow[], bills: readonly BillRef[], known: readonly string[], clock: Clock): AsyncGenerator<StreamEvent> {
  if (t.nodes.size > 0 || rows.length === 0) return;
  const bill = bills[0];
  const facts = bill ? await billRecord(deps, bill) : null;
  const titles = billTitles(facts);
  const forms = await getRecords(deps.db, [...new Set(rows.map((r) => r.ref))]);
  const named = new Set([...forms.values()].filter((f) => bill && f.source === "lda" && namesNumberAndTitle(f.payload as LdaFiling, bill, titles)).map((f) => f.ref));
  const ranked = rankForMap(rows, named);
  if (ranked.records.length === 0) return;
  t.ranked = { ids: new Set(ranked.records.map((c) => `client:${c.client.id}`)), clients: ranked.clients, records: ranked.drawn, ...(bill ? { bill: { label: billLabel(bill), title: facts?.title ?? null } } : {}) };
  yield* completeMap(t, deps, bills, known, clock);
  const shown = ranked.records.filter((c) => t.nodes.has(`client:${c.client.id}`)).length;
  if (t.nodes.size > 0) {
    yield { type: "records_map", drawn: t.nodes.size, notDrawn: ranked.clients - shown };
    const r = rankedEvent(t);
    if (r) yield r;
  }
}

/** Yields drops and notes each one, so the final panel check does not report the same statement again. */
function* noted(t: Tally, es: readonly StreamEvent[]): Generator<StreamEvent> {
  for (const e of es) {
    note(t, e);
    yield e;
  }
}

/** One Autofix call, only if the day's cap allows it. Returns the panel statements the browser now holds. */
async function* repairOnce(body: AskBody, deps: AskDeps, t: Tally, broken: string, known: readonly string[], maxNew: number, clock: Clock): AsyncGenerator<StreamEvent, string[]> {
  const day = easternDay();
  const paid = await charge(deps.db, deps.who, "repair", day);
  if (!paid.ok) {
    yield* noted(t, droppedForErrors(replyErrors(body.kind, body.person, broken), t.dropped));
    return t.panel;
  }
  let fixed: string;
  try {
    // The question line and the library only: no record ever goes to Autofix (data rule 9).
    const errors = replyErrors(body.kind, body.person, broken).map((e): OpenUIError => ({ source: "parser", code: e.code, message: e.message, statementId: e.statementId, component: e.component, path: e.path }));
    fixed = await deps.repair({ question: body.question ?? "", broken, errors, library: libraryForPrompt(body.person, body.kind === "first_answer" ? "full" : "panel") });
  } catch {
    await settle(deps.db, deps.who, "repair", day, { reserved: reserveCents("repair"), cents: 0, refundReply: false }).catch((e: unknown) => console.error(`ask: refunding a failed repair failed (${errorClass(e)})`)); // it never answered (Job D)
    yield* noted(t, droppedForErrors(replyErrors(body.kind, body.person, broken), t.dropped));
    return t.panel;
  }
  yield { type: "repaired" };
  t.panel = [];
  const have = new Set([...known, ...t.nodes.keys()]);
  yield* pass(t, deps, (async function* () { yield fixed; })(), have, Math.max(0, maxNew - t.added), clock);
  return t.panel;
}
