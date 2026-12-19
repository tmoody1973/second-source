// The "Working on it" list (Task 29), as pure state built only from events the stream sent: the agent's activity (each tool call
// and model step), the map statements as boxes arrive, the panel's first statement, then done or an error. Times are the
// browser's, in ms since the question was sent. Nothing here is guessed: a row exists only for an event that happened, except
// the map and the panel, which every first answer draws and which wait until their first statement.
import type { SourceName } from "@/lib/sources/result";
import type { Activity, ActivityState, StreamEvent } from "@/lib/stream/events";

/** `stopped`: still running when the answer ended, so closed by the end, not by its own result. */
type Entry = Activity & { startMs: number; endMs: number | null; first: boolean; stopped?: true };
/** `refused`: the spending limit stopped the answer before any work. `paused`: AI Gateway would not take the model call. */
type Phase = "running" | "done" | "failed" | "refused" | "paused";
export type WorkLog = {
  question: string;
  /** The browser's performance.now() when the question was sent; every time in the log counts from it. */
  t0: number;
  phase: Phase;
  entries: readonly Entry[];
  boxes: number;
  mapStartMs: number | null;
  panelStartMs: number | null;
  /** When the server's own bill card first reached the panel (written in code, not by the model). */
  cardMs?: number | null;
  /** The server's panel was a committee board (decision 063, or a saved one after a refusal, decision 065), not a bill card. */
  board?: true;
  endMs: number | null;
  /** The server's own time for the whole answer, from `done`: a replayed stream reaches the browser all at once. */
  serverMs: number | null;
};
export type RowState = "waiting" | ActivityState;
export type WorkRow = { key: string; state: RowState; label: string; elapsed: string | null };

export const startWork = (question: string, t0 = 0): WorkLog => ({ question, t0, phase: "running", entries: [], boxes: 0, mapStartMs: null, panelStartMs: null, endMs: null, serverMs: null });

const SOURCE_LABEL: Record<SourceName, string> = { lda: "Senate LDA", congress: "Congress.gov", fec: "FEC", senate: "Senate votes", legislators: "congress-legislators", govinfo: "GovInfo" };
const MAP_NODE = /^\s*[A-Za-z_][\w]*\s*=\s*MapNode\(/gm;

/** Closes the model steps still running at `at` as done: the model is writing now, or the answer is done. */
const closeModel = (es: readonly Entry[], at: number): readonly Entry[] => es.map((x) => (x.endMs === null && x.step === "model" ? { ...x, state: "done", endMs: at } : x));
/** Closes every other step still running at `at` as stopped: its own result never came. */
const stopRunning = (es: readonly Entry[], at: number): readonly Entry[] => es.map((x) => (x.endMs === null ? { ...x, state: "failed", endMs: at, stopped: true } : x));

function withActivity(l: WorkLog, a: Activity, at: number): WorkLog {
  const { id, step, state, source, count, detail, truncated, busy, waitSec, limited, hunted, of, cause } = a;
  const was = l.entries.find((x) => x.id === id);
  const next: Entry = {
    id, step, state,
    ...(source ? { source } : {}),
    // A running search's count is the matching filings read so far (Task 12): an update without one, such as a wait, keeps the last.
    ...((count ?? (state === "running" ? was?.count : undefined)) !== undefined ? { count: count ?? was?.count } : {}),
    ...((detail ?? was?.detail) ? { detail: detail ?? was?.detail } : {}),
    ...(truncated ? { truncated } : {}),
    ...(busy ? { busy } : {}),
    ...(cause ? { cause } : {}),
    // A wait lda.gov asked for is said while the step runs; an update without one keeps the last.
    ...(state === "running" && (waitSec ?? was?.waitSec) !== undefined ? { waitSec: waitSec ?? was?.waitSec } : {}),
    ...(state === "running" && (limited ?? was?.limited) ? { limited: true as const } : {}),
    ...(hunted !== undefined && of !== undefined ? { hunted, of } : {}),
    startMs: was?.startMs ?? at,
    endMs: state === "running" ? null : at,
    first: was?.first ?? (step === "model" && !l.entries.some((x) => x.step === "model")),
  };
  return { ...l, entries: was ? l.entries.map((x) => (x.id === id ? next : x)) : [...l.entries, next] };
}

/** One stream event at `at` ms since the question was sent. */
export function workEvent(l: WorkLog, e: StreamEvent, at: number): WorkLog {
  switch (e.type) {
    case "activity":
      return withActivity(l, e, at);
    case "statements": {
      // The bill card the server wrote: the model has not begun the panel, but the panel is not empty.
      if (e.by === "app") {
        // Boxes the server drew from the records (a committee board's map): counted as the model's are, but no model step closes.
        if (e.target !== "panel") {
          const boxes = [...e.text.matchAll(MAP_NODE)].length;
          return l.mapStartMs !== null ? { ...l, boxes: l.boxes + boxes } : { ...l, boxes, mapStartMs: at };
        }
        const board = e.text.startsWith("committee_board = CommitteeBoard(") && !l.board;
        if (!board && (l.cardMs ?? null) !== null) return l;
        return { ...l, ...(board ? { board: true as const } : {}), cardMs: l.cardMs ?? at };
      }
      if (e.target === "panel") return l.panelStartMs === null ? { ...l, panelStartMs: at, entries: closeModel(l.entries, at) } : l;
      const n = [...e.text.matchAll(MAP_NODE)].length;
      if (l.mapStartMs !== null) return { ...l, boxes: l.boxes + n };
      return { ...l, boxes: n, mapStartMs: at, entries: closeModel(l.entries, at) }; // the model is writing now
    }
    case "done":
      return l.phase === "running" ? { ...l, phase: "done", endMs: at, serverMs: e.timings?.totalMs ?? null, entries: stopRunning(closeModel(l.entries, at), at) } : l;
    case "limit": // the spending limit: the server says so, then done; nothing ran
      return l.phase === "running" ? { ...l, phase: "refused", endMs: at, entries: stopRunning(l.entries, at) } : l;
    case "model_paused": // what the records gave (a bill card's count) is in; the model never wrote
      return l.phase === "running" ? { ...l, phase: "paused", endMs: at, entries: stopRunning(closeModel(l.entries, at), at) } : l;
    case "error":
    case "reply_cut_off":
      return l.phase === "running" ? { ...l, phase: "failed", endMs: at, entries: stopRunning(l.entries, at) } : l;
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
    case "count_bill": {
      const forms = `the filings that name ${x.detail ?? "the bill"}`;
      return [`Counting ${forms}`, `Counted ${forms}`, forms];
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
    case "records_map": // the model could not answer: the map waits for the count and is drawn from it (Job D)
      return ["Waiting for the count to draw the map from the records", "Map from the records", "every filing in time to draw the map"];
  }
}

// Hunts raise possible leads; "leads" alone is what the map's status line counts (fix round 1: "18 leads" beside "0 leads").
const BUSY = "lda.gov was busy, the rest not read";
function countWords(x: Entry): string {
  if (x.count === undefined) return "";
  if (x.busy && x.step === "search_lobbying") return ` · ${x.count} read; ${BUSY}`;
  if (x.busy && x.step === "count_bill") return ` · ${plural(x.count, "filing", "filings")} read; ${BUSY}`;
  if (x.step === "search_lobbying") return x.count === 0 ? " · no records found" : x.truncated ? ` · first ${x.count} returned` : ` · ${x.count} found`;
  if (x.step === "hunts" || x.step === "run_hunts") return ` · ${x.count === 0 ? "no possible leads" : plural(x.count, "possible lead", "possible leads")}`;
  if (x.step === "count_bill") return x.count === 0 ? " · no records found" : ` · ${plural(x.count, "filing", "filings")}`;
  if (x.step === "get_links") return ` · ${plural(x.count, "line", "lines")}`;
  if (x.step === "get_committee_money") return ` · ${plural(x.count, "receipt", "receipts")}`;
  if (x.step === "records_map") return x.count === 0 ? " · nothing drawn" : ` · ${plural(x.count, "box", "boxes")}`;
  return "";
}

const isHunt = (x: Entry) => x.step === "hunts" || x.step === "run_hunts";
/** "Ran the lead hunts on 40 of 41 filings": said only when the hunts did not cover every filing they were given. */
const covered = (x: Entry): string => (isHunt(x) && x.hunted !== undefined && x.of !== undefined && x.hunted < x.of ? ` on ${x.hunted} of ${x.of} filings` : "");

/** Why a step could not check, in words. A read with nothing in it that lda.gov cut short, busy or at its page cap, is one. */
const CAUSE_WORDS: Record<NonNullable<Activity["cause"]>, string> = {
  rate_limited: "the request limit for the source was reached",
  timeout: "no answer in time",
  server_error: "the source did not answer",
  bad_request: "the source refused the request",
  failed: "an error stopped it",
};
const causeOf = (x: Entry): string => (x.cause ? ` · ${CAUSE_WORDS[x.cause]}` : x.busy ? " · lda.gov was busy, none read" : x.truncated ? " · the list was cut short" : "");
const isSearch = (x: Entry) => x.step === "search_lobbying" || x.step === "count_bill";
/** A running search's filings read so far that its finished list would count (the bill's own, within the question's filters), as
 *  its progress reported them (Task 12): a count, never an estimate. */
const soFar = (x: Entry): string => (x.step === "search_lobbying" && x.count !== undefined ? ` · ${plural(x.count, "matching filing", "matching filings")} read so far` : "");

function entryRow(x: Entry, now: number): WorkRow {
  const [running, done, thing] = words(x);
  // "No records found" only when the source answered with nothing: an empty read lda.gov cut short could not check (rules I1).
  const empty = x.state === "done" && x.count === 0 && isSearch(x);
  const state: RowState = empty ? (x.busy || x.truncated ? "could_not_check" : "none") : x.state;
  const label =
    state === "running" ? `${running}${where(x)}${soFar(x)}${x.waitSec !== undefined ? ` · lda.gov asked us to wait ${x.waitSec} s` : x.limited ? " · lda.gov is limiting requests" : ""}`
    : state === "done" ? `${done}${covered(x)}${where(x)}${countWords(x)}`
    : state === "none" ? `${done}${where(x)} · no records found`
    : state === "could_not_check" ? `Could not check ${thing}${where(x)}${causeOf(x)}`
    : `Stopped: ${running}${where(x)}`;
  const end = x.endMs ?? now;
  return { key: x.id, state, label, elapsed: end > x.startMs ? secs(end - x.startMs) : null };
}

/** The rows to show at `now`: the steps in the order they began, then the map and the panel. */
export function workRows(l: WorkLog, now: number): readonly WorkRow[] {
  const steps = l.entries.map((x) => {
    // A tool that failed on its own result (not stopped by the answer's end) could not check its source.
    if (x.state === "failed" && x.step !== "model" && !x.stopped) return entryRow({ ...x, state: "could_not_check" }, now);
    return entryRow(x, now);
  });
  const mapEnd = l.panelStartMs ?? l.endMs;
  const map: WorkRow =
    l.mapStartMs === null ? (l.phase === "running" ? { key: "map", state: "waiting", label: "Draw the map", elapsed: null } : { key: "map", state: "none", label: "No map drawn", elapsed: null })
    : mapEnd === null ? { key: "map", state: "running", label: `Drawing the map · ${plural(l.boxes, "box", "boxes")} so far`, elapsed: secs(now - l.mapStartMs) }
    : { key: "map", state: "done", label: `Drew the map · ${plural(l.boxes, "box", "boxes")}`, elapsed: secs(mapEnd - l.mapStartMs) };
  const card = (l.cardMs ?? null) !== null;
  const what = l.board ? "the committee board" : "the bill card";
  const panel: WorkRow =
    l.panelStartMs === null && card
      ? l.phase === "running"
        ? { key: "panel", state: "waiting", label: l.board ? "Showing the committee board from the records" : "Showing the bill card from the records; the rest of your panel is waiting", elapsed: null }
        : { key: "panel", state: "done", label: `Showed ${what} from the records`, elapsed: null }
      : l.panelStartMs === null ? (l.phase === "running" ? { key: "panel", state: "waiting", label: "Build your panel", elapsed: null } : { key: "panel", state: "none", label: "No panel built", elapsed: null })
    : l.endMs === null ? { key: "panel", state: "running", label: "Building your panel", elapsed: secs(now - l.panelStartMs) }
    : { key: "panel", state: l.phase === "failed" ? "failed" : "done", label: l.phase === "failed" ? "Stopped: Building your panel" : "Built your panel", elapsed: secs(l.endMs - l.panelStartMs) };
  return [...steps, map, panel];
}

/** The one line the list collapses to: "Checked 279 filings in 41 s". */
export function workSummary(l: WorkLog): string {
  // The longer of the two clocks: the browser's is ~0 for a replay, the server's leaves out the network (fix: "in 0 s").
  const ms = Math.max(l.endMs ?? 0, l.serverMs ?? 0);
  const s = ms < 500 ? "under 1 s" : `${Math.round(ms / 1000)} s`;
  if (l.phase === "refused") return "Not run · spending limit";
  if (l.phase === "paused") return "Live answers paused";
  if (l.phase === "failed") return `Stopped after ${s}`;
  const filings = l.entries.reduce((n, x) => n + (x.step === "search_lobbying" && x.state === "done" ? (x.count ?? 0) : 0), 0);
  return filings > 0 ? `Checked ${plural(filings, "filing", "filings")} in ${s}` : `Finished in ${s}`;
}
