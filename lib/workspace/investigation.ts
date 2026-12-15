// The workspace's state and how one stream event changes it. Pure: every change returns a new state (rule 11).
// The map only ever grows (decision 001, ruling 1: merge keys on node id and on from, to and record, never on a name).
import { mergeMap, type MapProgram } from "@/lib/map/merge";
import { parseStatement, stringArg } from "@/lib/map/statements";
import type { Person } from "@/lib/openui/persons-core";
import type { StreamEvent } from "@/lib/stream/events";
import { hasPanelHead, panelProgram } from "@/lib/stream/panel-program";

/** Where a notice shows: on the map's status line, or in the panel. Panel notices clear when a new panel is asked for. */
export type Channel = "map" | "panel";
export type Notice = { channel: Channel; event: StreamEvent };

export type InvestigationState = {
  investigationId: string | null;
  person: Person;
  /** Whom the panel on screen was asked for: it is drawn with that person's library, whatever the switch says now (finding 4). */
  panelPerson: Person;
  map: MapProgram;
  panelStatements: readonly string[];
  panel: string;
  selectedNodeId: string | null;
  pending: { tap: number; panel: number };
  notices: readonly Notice[];
};

export const initialState = (person: Person = "reporter"): InvestigationState => ({
  investigationId: null,
  person,
  panelPerson: person,
  map: "",
  panelStatements: [],
  panel: "",
  selectedNodeId: null,
  pending: { tap: 0, panel: 0 },
  notices: [],
});

const MAP_COMPONENTS = new Set(["MapNode", "MapLink", "MapCanvas"]);

/** Ruling 4: every event but statements and done is a notice, and every notice has a home. */
export function channelOf(e: StreamEvent): Channel {
  switch (e.type) {
    case "link_dropped":
    case "node_capped":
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
    case "done":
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
    case "statements":
      return e.target === "map" ? { ...s, map: mergeMap(s.map, [e.text]) } : withPanel(s, [...s.panelStatements, e.text]);
    case "repaired": // the server sends the panel again, repaired: what came before it is replaced
      return notice(withPanel(s, []), e);
    case "done":
      return s;
    case "link_dropped":
    case "statement_dropped":
    case "node_capped":
    case "could_not_check":
    case "no_records":
    case "limit":
    case "reply_cut_off":
    case "error":
      return notice(s, e);
    default: {
      const never: never = e;
      return never;
    }
  }
}

/** A new panel is on its way, asked for `person`: the old panel and its notices go. */
export const startPanel = (s: InvestigationState, person: Person): InvestigationState => ({
  ...withPanel(s, []),
  panelPerson: person,
  notices: s.notices.filter((n) => n.channel !== "panel"),
});

// ponytail: a line-by-line read of the map program; fine at the 100s of statements one investigation reaches.
const components = (map: MapProgram) => map.split("\n").flatMap((l) => parseStatement(l) ?? []);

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
