// The "Working on it" list (Task 29), as pure state built only from events the stream sent: the agent's activity (each tool call
// and model step), the map statements as boxes arrive, the panel's first statement, then done or an error. Times are the
// browser's, in ms since the question was sent. Nothing here is guessed: a row exists only for an event that happened, except
// the map and the panel, which every first answer draws and which wait until their first statement.
import type { SourceName } from "@/lib/sources/result";
import type { Activity, ActivityState, StreamEvent } from "@/lib/stream/events";

type Entry = Activity & { startMs: number; endMs: number | null; first: boolean };
type Phase = "running" | "done" | "failed";
export type WorkLog = {
  question: string;
  /** The browser's performance.now() when the question was sent; every time in the log counts from it. */
  t0: number;
  phase: Phase;
  entries: readonly Entry[];
  boxes: number;
  mapStartMs: number | null;
  panelStartMs: number | null;
  endMs: number | null;
};
export type RowState = "waiting" | ActivityState;
export type WorkRow = { key: string; state: RowState; label: string; elapsed: string | null };

export const startWork = (question: string, t0 = 0): WorkLog => ({ question, t0, phase: "running", entries: [], boxes: 0, mapStartMs: null, panelStartMs: null, endMs: null });

const SOURCE_LABEL: Record<SourceName, string> = { lda: "Senate LDA", congress: "Congress.gov", fec: "FEC", senate: "Senate votes", legislators: "congress-legislators" };
const MAP_NODE = /^\s*[A-Za-z_][\w]*\s*=\s*MapNode\(/gm;

/** Closes every step still running at `at`, with `state`. */
const closeRunning = (es: readonly Entry[], at: number, state: ActivityState, step?: Entry["step"]): readonly Entry[] =>
  es.map((x) => (x.endMs === null && (step === undefined || x.step === step) ? { ...x, state, endMs: at } : x));

function withActivity(l: WorkLog, a: Activity, at: number): WorkLog {
  const { id, step, state, source, count, detail } = a;
  const was = l.entries.find((x) => x.id === id);
  const next: Entry = { id, step, state, ...(source ? { source } : {}), ...(count !== undefined ? { count } : {}), ...((detail ?? was?.detail) ? { detail: detail ?? was?.detail } : {}), startMs: was?.startMs ?? at, endMs: state === "running" ? null : at, first: was?.first ?? (step === "model" && !l.entries.some((x) => x.step === "model")) };
  return { ...l, entries: was ? l.entries.map((x) => (x.id === id ? next : x)) : [...l.entries, next] };
}

/** One stream event at `at` ms since the question was sent. */
export function workEvent(l: WorkLog, e: StreamEvent, at: number): WorkLog {
  switch (e.type) {
    case "activity":
      return withActivity(l, e, at);
    case "statements": {
      if (e.target === "panel") return l.panelStartMs === null ? { ...l, panelStartMs: at, entries: closeRunning(l.entries, at, "done", "model") } : l;
      const n = [...e.text.matchAll(MAP_NODE)].length;
      if (l.mapStartMs !== null) return { ...l, boxes: l.boxes + n };
      return { ...l, boxes: n, mapStartMs: at, entries: closeRunning(l.entries, at, "done", "model") }; // the model is writing now
    }
    case "done":
      return l.phase === "running" ? { ...l, phase: "done", endMs: at, entries: closeRunning(l.entries, at, "done", "model") } : l;
    case "error":
    case "reply_cut_off":
      return l.phase === "running" ? { ...l, phase: "failed", endMs: at, entries: closeRunning(l.entries, at, "failed") } : l;
    default:
      return l;
  }
}

// The clock ticks once a second, so an event can arrive after its last tick: a step that just began reads 0.0 s, never less.
const secs = (ms: number): string => `${(Math.max(0, ms) / 1000).toFixed(1)} s`;
const where = (x: Entry): string => (x.source ? ` · ${SOURCE_LABEL[x.source]}` : "");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** [running words, done words, the thing a "Could not check" names]. */
function words(x: Entry): [string, string, string] {
  switch (x.step) {
    case "model":
      return x.first ? ["Reading the question", "Read the question", "the question"] : ["Reading what came back", "Read what came back", "the next step"];
    case "search_lobbying":
      return ["Searching lobbying filings", "Searched lobbying filings", "lobbying filings"];
    case "hunts":
    case "run_hunts":
      return ["Running the lead hunts", "Ran the lead hunts", "the lead hunts"];
    case "get_bill": {
      const bill = x.detail ?? "a bill";
      return [`Looking up ${bill}`, `Looked up ${bill}`, bill];
    }
    case "get_filing":
      return ["Reading a filing", "Read a filing", "a filing"];
    case "get_links":
      return ["Checking which lines the filings back", "Checked the lines the filings back", "the lines"];
    case "get_member":
      return ["Looking up a member of Congress", "Looked up a member of Congress", "a member of Congress"];
    case "get_committee_money":
      return ["Reading committee receipts", "Read committee receipts", "committee receipts"];
    case "get_lead":
      return ["Reading a saved lead", "Read a saved lead", "a saved lead"];
  }
}

function countWords(x: Entry): string {
  if (x.count === undefined) return "";
  if (x.step === "search_lobbying") return x.count === 0 ? " · no records found" : ` · ${x.count} found`;
  if (x.step === "hunts" || x.step === "run_hunts") return ` · ${x.count === 0 ? "no leads" : plural(x.count, "lead", "leads")}`;
  if (x.step === "get_links") return ` · ${plural(x.count, "line", "lines")}`;
  if (x.step === "get_committee_money") return ` · ${plural(x.count, "receipt", "receipts")}`;
  return "";
}

function entryRow(x: Entry, now: number): WorkRow {
  const [running, done, thing] = words(x);
  const state: RowState = x.state === "done" && x.count === 0 && x.step === "search_lobbying" ? "none" : x.state;
  const label =
    state === "running" ? `${running}${where(x)}`
    : state === "done" ? `${done}${where(x)}${countWords(x)}`
    : state === "none" ? `${done}${where(x)} · no records found`
    : state === "could_not_check" ? `Could not check ${thing}${where(x)}`
    : `Stopped: ${running}${where(x)}`;
  const end = x.endMs ?? now;
  return { key: x.id, state, label, elapsed: end > x.startMs ? secs(end - x.startMs) : null };
}

/** The rows to show at `now`: the steps in the order they began, then the map and the panel. */
export function workRows(l: WorkLog, now: number): readonly WorkRow[] {
  const steps = l.entries.map((x) => {
    // A tool that failed on its own (not stopped by an error) could not check its source.
    if (x.state === "failed" && x.step !== "model" && l.phase !== "failed") return entryRow({ ...x, state: "could_not_check" }, now);
    return entryRow(x, now);
  });
  const mapEnd = l.panelStartMs ?? l.endMs;
  const map: WorkRow =
    l.mapStartMs === null ? (l.phase === "running" ? { key: "map", state: "waiting", label: "Draw the map", elapsed: null } : { key: "map", state: "none", label: "No map drawn", elapsed: null })
    : mapEnd === null ? { key: "map", state: "running", label: `Drawing the map · ${plural(l.boxes, "box", "boxes")} so far`, elapsed: secs(now - l.mapStartMs) }
    : { key: "map", state: "done", label: `Drew the map · ${plural(l.boxes, "box", "boxes")}`, elapsed: secs(mapEnd - l.mapStartMs) };
  const panel: WorkRow =
    l.panelStartMs === null ? (l.phase === "running" ? { key: "panel", state: "waiting", label: "Build your panel", elapsed: null } : { key: "panel", state: "none", label: "No panel built", elapsed: null })
    : l.endMs === null ? { key: "panel", state: "running", label: "Building your panel", elapsed: secs(now - l.panelStartMs) }
    : { key: "panel", state: l.phase === "failed" ? "failed" : "done", label: l.phase === "failed" ? "Stopped: Building your panel" : "Built your panel", elapsed: secs(l.endMs - l.panelStartMs) };
  return [...steps, map, panel];
}

/** The one line the list collapses to: "Checked 279 filings in 41 s". */
export function workSummary(l: WorkLog): string {
  const s = `${Math.round((l.endMs ?? 0) / 1000)} s`;
  if (l.phase === "failed") return `Stopped after ${s}`;
  const filings = l.entries.reduce((n, x) => n + (x.step === "search_lobbying" && x.state === "done" ? (x.count ?? 0) : 0), 0);
  return filings > 0 ? `Checked ${plural(filings, "filing", "filings")} in ${s}` : `Finished in ${s}`;
}
