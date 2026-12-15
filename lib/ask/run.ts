// The ask pipeline (decision 017): charge, find or make the investigation, take the model's reply, and let the browser see only
// what the server has checked against filed records. A reply that breaks lang-core's schema is repaired once; one that was cut
// off is not. The checked map is saved at the end, and every stream ends with `done`.
import type { OpenUIError } from "@openuidev/lang-core";
import type { Db } from "@/lib/db/client";
import { FIRST_ANSWER_MAX_NEW_NODES, TAP_MAX_NEW_NODES } from "@/lib/openui/caps";
import { libraryForPrompt } from "@/lib/openui/prompt-library";
import { charge, type Who } from "@/lib/limits/spend";
import { checkStream } from "@/lib/map/check-stream";
import { stripProse } from "@/lib/map/prose";
import { parseStatement, stringArg } from "@/lib/map/statements";
import { getRecords } from "@/lib/records/cache";
import type { RepairRequest } from "@/lib/model/autofix";
import type { StreamEvent } from "@/lib/stream/events";
import type { NodeKind, Tier } from "@/lib/domain";
import type { AskBody } from "./body";
import { leadIdsFor } from "../agent/lead-tools";
import { vetPanelStatement } from "./leads";
import { createInvestigation, existingNodes, persistMap, type MapLinkRow, type MapNodeRow } from "./persist";
import { cutOffReason, type CutOffReason, type SessionFn } from "./session";
import { droppedForErrors, panelErrors, replyErrors, touchesPanel } from "./validate";

export type AskDeps = { db: Db; who: Who; session: SessionFn; repair: (req: RepairRequest) => Promise<string>; signal: AbortSignal };
export type AskStart =
  | { status: "not_found" }
  | { status: "ok"; investigationId: string | null; events: AsyncGenerator<StreamEvent> };

type Clock = { t0: number; firstStatementsMs: number | null };
type Tally = { hunted: Map<string, readonly string[]>; perCall: Map<string, ReadonlySet<string>>; nodes: Map<string, MapNodeRow>; links: MapLinkRow[]; panel: string[]; dropped: Set<string>; added: number };
const owner = (who: Who): string => `${who.kind}:${who.id}`;
const tierOf = (t: string | null): Tier => (t === "ground_truth" ? "ground_truth" : "tentative");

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
  const paid = await charge(deps.db, deps.who, body.kind);
  if (!paid.ok) return { status: "ok", investigationId: null, events: single({ type: "limit", reason: paid.reason, message: paid.message }, done(clock)) };
  let investigationId: string;
  if (body.investigationId) {
    investigationId = body.investigationId;
  } else {
    const q = (body.question ?? "").trim();
    investigationId = await createInvestigation(deps.db, owner(deps.who), { title: q.slice(0, 80) || "Untitled", startQuestion: q, personSetting: body.person });
  }
  return { status: "ok", investigationId, events: stream(body, deps, investigationId, known, clock) };
}

const done = (c: Clock): StreamEvent => ({ type: "done", timings: { firstStatementsMs: c.firstStatementsMs, totalMs: Math.round(performance.now() - c.t0) } });

async function* stream(body: AskBody, deps: AskDeps, investigationId: string, known: readonly string[], clock: Clock): AsyncGenerator<StreamEvent> {
  const tally: Tally = { hunted: new Map(), perCall: new Map(), nodes: new Map(), links: [], panel: [], dropped: new Set(), added: 0 };
  const maxNew = body.kind === "first_answer" ? FIRST_ANSWER_MAX_NEW_NODES : TAP_MAX_NEW_NODES;
  try {
    const first = yield* pass(tally, deps, deps.session({ kind: body.kind, person: body.person, question: body.question, nodeId: body.nodeId, existingNodeIds: known, signal: deps.signal, onHunts: (id, uuids) => { if (uuids === null) tally.hunted.delete(id); else tally.hunted.set(id, uuids); } }), new Set(known), maxNew, clock);
    if (first.cutOff) {
      yield { type: "reply_cut_off", reason: first.cutOff }; // already-checked statements stay; nothing is sent to repair
    } else if (first.reply.trim() === "") {
      yield { type: "error", message: "The model returned no reply." };
    } else {
      const reply = stripProse(first.reply); // narration never reaches lang-core, so it cannot hide a real error
      const errors = replyErrors(body.kind, body.person, reply);
      let finalPanel = tally.panel;
      if (touchesPanel(errors)) finalPanel = yield* repairOnce(body, deps, tally, reply, known, maxNew, clock);
      for (const e of droppedForErrors(panelErrors(body.person, finalPanel), tally.dropped)) yield e;
    }
  } catch (e) {
    // The cause is not sent on: it could name a path or carry a header. The log line has the class only.
    console.error(`ask: stream failed (${errorClass(e)})`);
    yield { type: "error", message: "The answer could not be completed. Try again." };
  } finally {
    try {
      await persistMap(deps.db, investigationId, [...tally.nodes.values()], tally.links);
    } catch (e) {
      console.error(`ask: saving the map failed (${errorClass(e)})`); // the stream ends anyway; the next load shows what was saved
    }
  }
  yield done(clock);
}

/** The lead ids this request's run_hunts calls raise: the union of each call over its own filings (the hunts compare filings within a call). */
async function suppliedLeads(db: Db, t: Tally): Promise<ReadonlySet<string>> {
  const out = new Set<string>();
  for (const [id, uuids] of t.hunted) {
    let ids = t.perCall.get(id);
    if (ids === undefined) {
      ids = await leadIdsFor(db, uuids);
      t.perCall.set(id, ids);
    }
    ids.forEach((l) => out.add(l));
  }
  return out;
}

const errorClass = (e: unknown): string => (e instanceof Error ? e.constructor.name : typeof e);

type PassResult = { reply: string; cutOff: CutOffReason | null };

/** Pipes one reply through checkStream and vets what comes out. Notes in `t` what was let through. */
async function* pass(t: Tally, deps: AskDeps, source: AsyncIterable<string>, existing: ReadonlySet<string>, maxNew: number, clock: Clock): AsyncGenerator<StreamEvent, PassResult> {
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
  for await (const e of checkStream(tee(), { lookup, maxNewNodes: maxNew, existingNodeIds: existing })) {
    const out = e.type === "statements" && e.target === "panel" ? await vetPanelStatement(deps.db, e.text, await suppliedLeads(deps.db, t)) : e;
    note(t, out);
    if (out.type === "statements" && clock.firstStatementsMs === null) clock.firstStatementsMs = Math.round(performance.now() - clock.t0);
    yield out;
  }
  return { reply, cutOff };
}

function note(t: Tally, e: StreamEvent): void {
  if (e.type === "statement_dropped") t.dropped.add(e.name);
  if (e.type !== "statements") return;
  if (e.target === "panel") {
    t.panel.push(e.text);
    return;
  }
  const p = parseStatement(e.text);
  if (!p) return;
  if (p.component === "MapNode") {
    const [id, kind, label] = [stringArg(p.args[0]), stringArg(p.args[1]), stringArg(p.args[2])];
    if (id !== null && kind !== null && label !== null) {
      t.nodes.set(id, { id, kind: kind as NodeKind, label, tier: tierOf(stringArg(p.args[4])) });
      t.added += 1;
    }
  } else if (p.component === "MapLink") {
    const [from, to] = [stringArg(p.args[0]), stringArg(p.args[1])];
    if (from !== null && to !== null) t.links.push({ from, to, tier: tierOf(stringArg(p.args[4])) });
  }
}

/** One Autofix call, only if the day's cap allows it. Returns the panel statements the browser now holds. */
async function* repairOnce(body: AskBody, deps: AskDeps, t: Tally, broken: string, known: readonly string[], maxNew: number, clock: Clock): AsyncGenerator<StreamEvent, string[]> {
  const paid = await charge(deps.db, deps.who, "repair");
  if (!paid.ok) {
    for (const e of droppedForErrors(replyErrors(body.kind, body.person, broken), t.dropped)) yield e;
    return t.panel;
  }
  let fixed: string;
  try {
    // The question line and the library only: no record ever goes to Autofix (data rule 9).
    const errors = replyErrors(body.kind, body.person, broken).map((e): OpenUIError => ({ source: "parser", code: e.code, message: e.message, statementId: e.statementId, component: e.component, path: e.path }));
    fixed = await deps.repair({ question: body.question ?? "", broken, errors, library: libraryForPrompt(body.person, body.kind === "first_answer" ? "full" : "panel") });
  } catch {
    for (const e of droppedForErrors(replyErrors(body.kind, body.person, broken), t.dropped)) yield e;
    return t.panel;
  }
  yield { type: "repaired" };
  t.panel = [];
  const have = new Set([...known, ...t.nodes.keys()]);
  yield* pass(t, deps, (async function* () { yield fixed; })(), have, Math.max(0, maxNew - t.added), clock);
  return t.panel;
}
