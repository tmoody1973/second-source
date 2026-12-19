import type { FactRow, Facts } from "@/lib/panel/facts";
import type { CouldNotCheck, SourceName } from "@/lib/sources/result";
import type { MapRecord } from "@/lib/bill/rank";
import type { PacGrade } from "@/lib/money/pac-evidence";

export type StatementDropReason = "malformed" | "model_wrote_lead" | "invalid_props" | "unknown_lead" | "reply_not_readable" | "prose" | "no_statements" | "panel_on_tap" | "model_wrote_figure" | "model_wrote_badge" | "record_not_on_file" | "record_does_not_show_value";
export type LinkDropReason = "record_not_on_file" | "record_does_not_show_link" | "malformed" | "model_wrote_lead";

/** What a tool call or model step is doing, from the agent's own events (Task 29). No model text ever rides on one. */
export type ActivityStep = "model" | "search_lobbying" | "hunts" | "get_filing" | "get_bill" | "count_bill" | "get_links" | "run_hunts" | "get_member" | "get_committee_money" | "get_lead" | "records_map";
export type ActivityState = "running" | "done" | "none" | "could_not_check" | "failed";
export type Activity = {
  id: string;
  step: ActivityStep;
  state: ActivityState;
  source?: SourceName;
  /** A real count from the tool's result: filings found, leads raised, links checked. */
  count?: number;
  /** A bill's number, as "S. 1367", taken from the tool's validated input. */
  detail?: string;
  /** A search the source cut short: `count` is the filings returned, not all there are. */
  truncated?: true;
  /** lda.gov was too busy to answer every page: `count` is what was read, and the rest was not (the CHIPS run, 2026-12-17). */
  busy?: true;
  /** With `busy`: the first and last day the filings read were posted (YYYY-MM-DD, as filed), from the records (Job C). */
  posted?: { from: string; to: string };
  /** A bill search (ruling 2): the map ids of the clients it ranked by forms naming the bill, and how many clients there were. */
  ranked?: {
    ids: readonly string[];
    clients: number;
    /** Each ranked record's box, newest form naming the bill, outside firm and name family (rulings 3 and 4): never sent to the browser. */
    records?: readonly MapRecord[];
    /** The bill as the map's ranked line names it. */
    bill?: { label: string; title: string | null };
  };
  /** A running step: lda.gov answered 429 and asked the app to wait this many seconds before asking again. */
  waitSec?: number;
  /** A running step: lda.gov is limiting requests but sent no Retry-After, so no number is said (we waited our own default). */
  limited?: true;
  /** A step that could not check: why, when the tool or the server said (rules review I1); "failed" is an error that stopped it. */
  cause?: CouldNotCheck["reason"] | "failed";
  /** Lead hunts: the filings they ran over, of those they were given. */
  hunted?: number;
  of?: number;
};

/** The rows behind a tap panel's figures, and how the server wrote them (plain: Everyone's summary sentence). */
export type PanelRows = { nodeId: string; rows: readonly FactRow[]; cut: Facts["cut"]; plain: boolean };

/** The employer spellings FEC's summary listed for a company not set up (decision 066), each with FEC's own count of the gifts
 *  filed under it (never dollars) and whether it starts ticked. `cycle`: the two-year period read. could_not_check: FEC did not
 *  answer, so the spellings are unknown (rule 5), never "none". */
export type EmployerChoice =
  | { status: "found"; spellings: readonly { spelling: string; giftCount: number; ticked: boolean }[]; partial: { read: number; of: number } | null; cycle: number }
  | { status: "none"; cycle: number }
  | { status: "could_not_check" };

/** What /api/ask and /api/tap send to the browser, one JSON object per line. */
export type StreamEvent =
  // by: "app" marks a statement the server wrote from the records (the bill card, its panel), not the model's reply.
  | { type: "statements"; target: "map" | "panel"; text: string; by?: "app" }
  | { type: "link_dropped"; from: string; to: string; recordRef: string; reason: LinkDropReason }
  // A map statement the server could not read in canonical form is dropped, never sent on.
  // A lead is raised only by the app's hunts, with its checks; one the model writes is dropped (rule 6).
  // `component` names a panel component whose props failed the schema or whose lead the app never supplied, so the screen
  // can say "Could not show this item (<Component>)" instead of letting it vanish.
  | { type: "statement_dropped"; name: string; reason: StatementDropReason; component?: string }
  | { type: "node_capped"; nodeId: string }
  | { type: "could_not_check"; source: SourceName; retryAfterSec?: number }
  // The source answered and holds nothing for this request (rule 5): nothing is drawn, and the screen says "no records found".
  | { type: "no_records"; source: SourceName }
  | { type: "limit"; reason: "person_cap" | "network_cap" | "overall_ceiling" | "web_cap" | "presenter_cap" | "live_boards" | "board_cap"; message: string }
  // The model's reply ended abnormally (token cap, or the stream stopped). Map statements already checked stay; nothing is repaired.
  | { type: "reply_cut_off"; reason: "no_done" | "length" | "aborted" }
  | { type: "repaired" }
  // timings: ms since the request began, for the first statements event and for the end. Readers may ignore them.
  | { type: "done"; timings?: { firstStatementsMs: number | null; totalMs: number } }
  | { type: "error"; message: string }
  // AI Gateway would not take the model call (no credit, or the key refused): the screen says live answers are paused and offers
  // the saved examples. What the app read from the records (a bill card's filings) still arrives.
  | { type: "model_paused" }
  // The model could not answer, so the server drew the map from the records alone (Job C): `drawn` boxes for filers and clients,
  // `notDrawn` more on the forms read left off. Its lines passed the same record check as the model's.
  | { type: "records_map"; drawn: number; notDrawn: number }
  // A bill question's boxes are its clients ranked by how many forms name the bill (ruling 2, lib/bill/rank.ts): `shown` of them
  // are on the map, of the `of` ranked; `others` clients on the forms are not. A count of forms, never of money or importance.
  // `order`: the drawn ranked records' map ids, in rank order (the map's organization column follows it). `bill`: the bill as the
  // line names it. Rulings 1 to 3 (2026-12-18, decision 038).
  // `partial`: drawn from a count lda.gov was too busy to finish; `of` and `others` count only the filings it answered (fix round 1).
  | { type: "ranked"; shown: number; of: number; others: number; order?: readonly string[]; bill?: { label: string; title: string | null }; partial?: true }
  // A tap panel's node rows, as the server counted its figures (Task 23): the dials count them again in the browser. No notice.
  | ({ type: "panel_rows" } & PanelRows)
  // A bill question: which Congress's bill the answer shows, in words, and a question that searches the other (bill numbers
  // start over every Congress). Written by the server from the question alone, before the agent runs.
  | { type: "bill_scope"; text: string; other: { label: string; question: string } }
  // lda.gov is holding this request: `asked: true` with the seconds its Retry-After named, as sent; `asked: false` when it sent
  // none (our own retry default is never said as its request). A panel's loading line says so. Live only.
  | { type: "source_wait"; source: "lda"; asked: true; waitSec: number }
  | { type: "source_wait"; source: "lda"; asked: false }
  // atMs: ms since the request began, when the server saw it.
  | ({ type: "activity"; atMs: number } & Activity)
  // The committee board's PAC question (rule 3, decision 063): the company's candidate PAC and the evidence the board shows beside
  // it. `answer` null: the person has not answered, and the board waits. yes/no: the answer this board was built with. Kept in
  // the saved log, so a reload knows the answer; the browser sends it with the next press on the committee box.
  | { type: "committee_confirm"; committeeCode: string; companySlug: string; pac: { committeeId: string; name: string; affiliatedCommitteeName: string | null; grade: PacGrade }; answer: "yes" | "no" | null }
  // The committee map left out members whose records could not be read in full (decision 062): said on the map's status line.
  | { type: "committee_map"; heldBack: number }
  // A company not set up for the committee board (decision 066): the spellings FEC files its employees' gifts under, for the person
  // to tick. `confirmed` null: no board yet, the person picks. A list: the spellings this board was built from, exactly. Kept in
  // the saved log, so a reload shows the picker and a press on the committee box builds the board from the same spellings.
  | { type: "committee_employers"; committeeCode: string; company: string; found: EmployerChoice; confirmed: readonly string[] | null };

export function encodeEvent(e: StreamEvent): string {
  return `${JSON.stringify(e)}\n`;
}

/** Splits `carry + chunk` into whole lines; the unfinished last line comes back as the new carry. */
export function decodeEvents(chunk: string, carry: string): { events: StreamEvent[]; carry: string } {
  const lines = `${carry}${chunk}`.split("\n");
  const rest = lines.pop() ?? "";
  const events = lines.filter((l) => l.trim() !== "").map((l) => JSON.parse(l) as StreamEvent);
  return { events, carry: rest };
}
