// The workspace's state and how one stream event changes it. Pure: every change returns a new state (rule 11).
// The map only ever grows (decision 001, ruling 1: merge keys on node id and on from, to and record, never on a name).
import { mergeMap, type MapProgram } from "@/lib/map/merge";
import { parseStatement, stringArg } from "@/lib/map/statements";
import { DEFAULT_PERSON, type Person } from "@/lib/openui/persons-core";
import type { PanelRows, StreamEvent } from "@/lib/stream/events";
import { hasPanelHead, panelProgram } from "@/lib/stream/panel-program";
import type { WorkLog } from "./work-log";

/** Where a notice shows: on the map's status line, or in the panel. Panel notices clear when a new panel is asked for. */
export type Channel = "map" | "panel";
/** `retry`: an error's own Try again key (use-investigation), so each error resends the request behind it and nothing else. */
export type Notice = { channel: Channel; event: StreamEvent; retry?: string };

export type InvestigationState = {
  investigationId: string | null;
  person: Person;
  /** Whom the panel on screen was asked for: it is drawn with that person's library, whatever the switch says now (finding 4). */
  panelPerson: Person;
  map: MapProgram;
  panelStatements: readonly string[];
  panel: string;
  /** The rows behind a tap panel's figures (Task 23), for the dials; null when the panel has none. */
  panelRows: PanelRows | null;
  /** Why a panel request is held by lda.gov, while the panel is empty; null otherwise. Live only (never replayed). */
  panelWait: PanelWait | null;
  selectedNodeId: string | null;
  pending: { tap: number; panel: number };
  notices: readonly Notice[];
  /** The first answer's "Working on it" list (./work-log.ts); null before any question. */
  work: WorkLog | null;
  /** Every statements event that reached the browser, in order: what "Show the code" prints (Task 24b). */
  code: readonly CodeLine[];
  /** The person's answers to committee boards' PAC questions, by committee code (committee_confirm, decision 063): sent again with
   *  the next press on that committee box, so the board is never asked twice. Replayed from the log on a reload. */
  pacAnswers: Readonly<Record<string, "yes" | "no">>;
  /** The employer spellings for a company not set up (committee_employers, decision 066): the newest list, drawn by the
   *  employer picker above the panel; null when the question named a company that is set up, or none. */
  employers: Extract<StreamEvent, { type: "committee_employers" }> | null;
};

/** `asked: true`: the seconds are lda.gov's own Retry-After. `asked: false`: it is limiting requests and named no time. */
export type PanelWait = { asked: true; waitSec: number } | { asked: false };

export type CodeLine = { target: "map" | "panel"; text: string };

export const initialState = (person: Person = DEFAULT_PERSON): InvestigationState => ({
  investigationId: null,
  person,
  panelPerson: person,
  map: "",
  panelStatements: [],
  panel: "",
  panelRows: null,
  panelWait: null,
  selectedNodeId: null,
  pending: { tap: 0, panel: 0 },
  notices: [],
  work: null,
  code: [],
  pacAnswers: {},
  employers: null,
});

const MAP_COMPONENTS = new Set(["MapNode", "MapLink", "MapCanvas"]);

/** Ruling 4: every event but statements and done is a notice, and every notice has a home. */
export function channelOf(e: StreamEvent): Channel {
  switch (e.type) {
    case "link_dropped":
    case "node_capped":
    case "bill_scope": // which Congress the map's bill is: stays with the map
    case "records_map": // the map was drawn from the records without the model: said on the map's status line
    case "ranked": // who was drawn, by a count of forms: said on the map's status line
    case "committee_map": // members the committee map held back: said on the map's status line
      return "map";
    case "statement_dropped":
      return e.component === undefined || MAP_COMPONENTS.has(e.component) ? "map" : "panel";
    case "statements":
      return e.target;
    case "could_not_check":
    case "no_records":
    case "limit":
    case "reply_cut_off":
    case "repaired":
    case "error":
    case "model_paused":
    case "done":
    case "activity": // drawn by the working view, never as a notice
    case "source_wait": // kept with the panel's loading line, never a notice
    case "panel_rows": // kept with the panel for the dials, never a notice
    case "committee_confirm": // the board's PAC question: the board draws it; the answer is kept, never a notice
    case "committee_employers": // the employer picker draws it; never a notice
      return "panel";
    default: {
      const never: never = e;
      return never;
    }
  }
}

const withPanel = (s: InvestigationState, statements: readonly string[]): InvestigationState => ({
  ...s,
  panelStatements: statements,
  panel: hasPanelHead(statements) ? panelProgram(statements) : "",
});

const notice = (s: InvestigationState, e: StreamEvent): InvestigationState => ({ ...s, notices: [...s.notices, { channel: channelOf(e), event: e }] });

/** One event from a stream. `done` changes nothing here: the request's own end lowers `pending`. */
export function applyEvent(s: InvestigationState, e: StreamEvent): InvestigationState {
  switch (e.type) {
    case "statements": {
      const next = e.target === "map" ? { ...s, map: mergeMap(s.map, [e.text]) } : { ...withPanel(s, [...s.panelStatements, e.text]), panelWait: null };
      return { ...next, code: [...s.code, { target: e.target, text: e.text }] };
    }
    case "repaired": // the server sends the panel again, repaired: what came before it is replaced
      return notice(withPanel(s, []), e);
    case "panel_rows":
      return { ...s, panelRows: { nodeId: e.nodeId, rows: e.rows, cut: e.cut, plain: e.plain } };
    case "source_wait":
      return { ...s, panelWait: e.asked ? { asked: true, waitSec: e.waitSec } : { asked: false } };
    case "committee_confirm":
      return e.answer === null ? s : { ...s, pacAnswers: { ...s.pacAnswers, [e.committeeCode]: e.answer } };
    case "committee_employers":
      return { ...s, employers: e };
    case "done": // the end of a panel request clears its wait in the hook (use-investigation): another stream's done is not its end
    case "activity": // the working view's (./activity.ts); not part of the map or the panel
      return s;
    case "link_dropped":
    case "statement_dropped":
    case "node_capped":
    case "bill_scope":
    case "records_map":
    case "ranked":
    case "committee_map":
    case "could_not_check":
    case "no_records":
    case "limit":
    case "reply_cut_off":
    case "error":
    case "model_paused":
      return notice(s, e);
    default: {
      const never: never = e;
      return never;
    }
  }
}

/** The notice the last event added gets this retry key (an error, as use-investigation applies it). */
export const withRetry = (s: InvestigationState, retry: string): InvestigationState => {
  const last = s.notices.at(-1);
  return last ? { ...s, notices: [...s.notices.slice(0, -1), { ...last, retry }] } : s;
};

/** A new panel is on its way, asked for `person`: the old panel and its notices go. */
export const startPanel = (s: InvestigationState, person: Person): InvestigationState => ({
  ...withPanel(s, []),
  panelRows: null,
  panelWait: null,
  panelPerson: person,
  notices: s.notices.filter((n) => n.channel !== "panel"),
});

// ponytail: a line-by-line read of the map program; fine at the 100s of statements one investigation reaches.
const components = (map: MapProgram) => map.split("\n").flatMap((l) => parseStatement(l) ?? []);

// ---- Clicks on boxes still being drawn (Task 20b fix round 1) ----
// The server saves a stream's boxes only as that stream ends, and /api/tap and the panel refuse a box not yet saved. So a click
// on a box an unfinished stream drew waits for that stream's done; if the stream fails, the click is dropped and nothing is sent.

/** Each unfinished map-drawing stream's boxes, and the one click waiting on one of them. */
export type Drawing = {
  streams: Readonly<Record<string, { nodes: readonly string[]; failed: boolean }>>;
  held: { nodeId: string; stream: string } | null;
};
export const noDrawing: Drawing = { streams: {}, held: null };

export const drawingStarted = (d: Drawing, stream: string): Drawing => ({ ...d, streams: { ...d.streams, [stream]: { nodes: [], failed: false } } });

/** One event of a drawing stream: a MapNode adds its box; an error or a cut-off reply means its boxes may not be saved. */
export function drawingEvent(d: Drawing, stream: string, e: StreamEvent): Drawing {
  const s = d.streams[stream];
  if (!s) return d;
  if (e.type === "error" || e.type === "reply_cut_off") return { ...d, streams: { ...d.streams, [stream]: { ...s, failed: true } } };
  if (e.type !== "statements" || e.target !== "map") return d;
  const ids = components(e.text).flatMap((p) => (p.component === "MapNode" && stringArg(p.args[0]) ? [stringArg(p.args[0]) as string] : []));
  return ids.length === 0 ? d : { ...d, streams: { ...d.streams, [stream]: { ...s, nodes: [...s.nodes, ...ids] } } };
}

/** A click on a box: sent now, unless an unfinished stream drew it. Either way it replaces any click already waiting. */
export function clickBox(d: Drawing, nodeId: string): { drawing: Drawing; send: boolean } {
  const stream = Object.keys(d.streams).find((k) => d.streams[k]?.nodes.includes(nodeId));
  return stream === undefined ? { drawing: { ...d, held: null }, send: true } : { drawing: { ...d, held: { nodeId, stream } }, send: false };
}

/** A drawing stream ended: the box whose click was waiting on it, if the stream did not fail; otherwise nothing. */
export function drawingEnded(d: Drawing, stream: string): { drawing: Drawing; send: string | null } {
  const s = d.streams[stream];
  const rest = Object.fromEntries(Object.entries(d.streams).filter(([k]) => k !== stream));
  const mine = d.held?.stream === stream;
  return { drawing: { streams: rest, held: mine ? null : d.held }, send: mine && s && !s.failed ? (d.held as { nodeId: string }).nodeId : null };
}

export function mapCounts(map: MapProgram): { nodes: number; leads: number } {
  const nodes = components(map).filter((p) => p.component === "MapNode");
  return { nodes: nodes.length, leads: nodes.filter((p) => stringArg(p.args[1]) === "lead").length };
}

/** The label of a box on the map, for words like "No records found for INVARIANT LLC". */
export function nodeLabel(map: MapProgram, id: string | null): string | null {
  if (id === null) return null;
  const node = components(map).find((p) => p.component === "MapNode" && stringArg(p.args[0]) === id);
  return node ? stringArg(node.args[2]) : null;
}

/**
 * Whether the map is still drawing, so boxes keep the place they arrived in (MapCanvas). A first answer streams its map, then
 * its panel, on one request: the map is drawn once the panel starts, as the Working-on-it list says, and ranks then, not when
 * the whole request ends seconds later (Task 24b). A tap's stream draws until it ends.
 */
export const mapStreaming = (s: InvestigationState): boolean =>
  s.pending.tap > 0 && !(s.work?.phase === "running" && s.work.panelStartMs !== null);
