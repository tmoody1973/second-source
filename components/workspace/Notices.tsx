"use client";
// Every stream event that is not a statement gets words on screen or a count (ruling 4). Map events are counted on the map's
// status line; panel events show in the panel. Both switches are exhaustive: a new event type will not compile until it has a home.
import { CouldNotCheck } from "@/components/evidence/CouldNotCheck";
import { useRecordContext } from "@/lib/records/record-context";
import { NoRecords } from "@/components/evidence/NoRecords";
import type { StreamEvent } from "@/lib/stream/events";
import { mapCounts, type Notice } from "@/lib/workspace/investigation";
import { useId, useState, type ReactNode } from "react";
import { SavedExamples } from "./SavedExamples";
import { usePlain } from "@/lib/plain/wording-context";
import { readMap } from "@/lib/learn/from-map";

const NOTE = "m-0 text-[13px] text-bone";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The same statement can be reported twice (a failed repair re-reports it): count names, not events. */
function droppedByComponent(notices: readonly Notice[]): ReadonlyMap<string, ReadonlySet<string>> {
  const out = new Map<string, Set<string>>();
  for (const { event: e } of notices) {
    if (e.type !== "statement_dropped" || e.component === undefined) continue;
    out.set(e.component, (out.get(e.component) ?? new Set()).add(e.name));
  }
  return out;
}

type RankedNotice = { shown: number; of: number; others: number; bill?: { label: string; title: string | null }; partial?: true };
type MapTally = { lines: number; boxes: number; parts: Set<string>; records: { notDrawn: number } | null; ranked: RankedNotice | null; heldBack: number };
function tally(notices: readonly Notice[]): MapTally {
  const t: MapTally = { lines: 0, boxes: 0, parts: new Set(), records: null, ranked: null, heldBack: 0 };
  for (const n of notices.filter((x) => x.channel === "map")) {
    const e = n.event;
    if (e.type === "link_dropped") t.lines += 1;
    else if (e.type === "node_capped") t.boxes += 1;
    else if (e.type === "statement_dropped") t.parts.add(e.name);
    else if (e.type === "records_map") t.records = { notDrawn: e.notDrawn };
    else if (e.type === "ranked") t.ranked = { shown: e.shown, of: e.of, others: e.others, ...(e.bill ? { bill: e.bill } : {}), ...(e.partial ? { partial: true as const } : {}) };
    else if (e.type === "committee_map") t.heldBack = e.heldBack; // the newest committee map's count
  }
  return t;
}

/** A bill question's Congress, in the server's words, and a link that puts the other Congress's question in the box. At the top of
 *  the side panel: on the map it would sit over the first boxes. */
export function BillScopeLine({ notices }: { notices: readonly Notice[] }) {
  const e = notices.findLast((n) => n.event.type === "bill_scope")?.event;
  if (e?.type !== "bill_scope") return null;
  return (
    <p className="m-0 border-b border-rule px-6 py-3 text-[13px] leading-relaxed text-bone">
      {e.text}{" "}
      <a href={`/?q=${encodeURIComponent(e.other.question)}`} className="underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">
        {e.other.label}
      </a>
    </p>
  );
}

/**
 * Ruling 7 (decision 039): when a box of a name family is opened, the panel says what the family's records add up to, and the sum
 * is never shown without this label: distinct forms across the records whose names match once case, punctuation and endings
 * such as Inc are set aside. Each record stays its own box (rule 3). Nothing for a record with no similar names.
 */
export function FamilyLine({ map, nodeId }: { map: string; nodeId: string | null }) {
  const plain = usePlain();
  const node = nodeId ? readMap(map).nodes.find((n) => n.id === nodeId) : undefined;
  if (!node || node.familyForms === undefined || node.familyRecords === undefined || node.familyRecords < 2) return null;
  const text = plain
    ? `${plural(node.familyForms, "form", "forms")} across ${node.familyRecords} records with similar names. Each record is its own box; the forms do not show they are one company.`
    : `${plural(node.familyForms, "filing", "filings")} across ${node.familyRecords} client records with similar names. Each client record is its own box; no shared ID shows they are one organization.`;
  return <p data-testid="family-line" className="m-0 border-b border-rule px-6 py-3 text-[13px] leading-relaxed text-bone">{text}</p>;
}

/**
 * The status line's parts, in order: the count first, then each note. Desktop shows them in a row. `keep`: a phone never folds it: the
 * count, and any part that says the count is not complete (something not drawn, a part not shown, a count lda.gov answered only in part), (rule 5).
 * `split`: a folded part whose last clause is a gap; a phone keeps that clause in view and folds the rest (the desktop shows `node`).
 * Each part keeps the JSX it always had (the count is four text pieces, not one string): Chrome shapes a run of pieces a hair
 * differently from one string, and the desktop line must not move a pixel.
 */
type Part = { node: ReactNode; keep: boolean; split?: { fold: string; keep: string } };
function statusParts(map: string, notices: readonly Notice[], shown: number | null, plain: boolean): Part[] {
  const { nodes, leads } = mapCounts(map);
  const t = tally(notices);
  const count = shown !== null && shown < nodes ? `${shown} of ${nodes} nodes shown` : plural(nodes, "node", "nodes");
  const parts: (Part | null)[] = [
    { node: <>Map · {count} · {plural(leads, "lead", "leads")}</>, keep: true },
    t.lines > 0 ? { node: <>{plural(t.lines, "line", "lines")} not drawn: no matching filing</>, keep: true } : null,
    t.boxes > 0 ? { node: <>{plural(t.boxes, "box", "boxes")} not drawn: over the limit for one answer</>, keep: true } : null,
    t.parts.size > 0 ? { node: <>{plural(t.parts.size, "part", "parts")} of the reply not shown</>, keep: true } : null,
    t.records ? { node: "Drawn from the records alone, without the model", keep: false } : null,
    t.records && !t.ranked && t.records.notDrawn > 0 ? { node: <>{plural(t.records.notDrawn, "filer or client", "filers and clients")} on the forms read not drawn</>, keep: true } : null,
    t.ranked ? rankedPart(t.ranked, plain) : null,
    t.heldBack > 0 ? { node: heldBackLine(t.heldBack, plain), keep: true } : null,
  ];
  return parts.filter((x) => x !== null);
}

const STATUS = "m-0 flex flex-wrap gap-x-3 text-[13px] text-mute";

/**
 * `shown`: how many nodes the canvas draws (it folds some away); the line then says "N of M shown", never more than the screen.
 * `fold` (phones, phone plan Task 3): the count and any gap stay in view; a Details button opens the method text in place, word for
 * word, so the map keeps its room. Every word is one press away; none is dropped or reworded. `action` (folded only): the map's own
 * button (Walk me through this), set beside Details so the two share one row.
 */
export function MapStatus({ map, notices, shown = null, fold = false, action = null }: { map: string; notices: readonly Notice[]; shown?: number | null; fold?: boolean; action?: ReactNode }) {
  const parts = statusParts(map, notices, shown, usePlain());
  if (fold) return <FoldedStatus parts={parts} action={action} />;
  return (
    <p role="status" className={STATUS}>
      {parts.map((part, i) => <span key={i}>{part.node}</span>)}
    </p>
  );
}

/**
 * In view, and announced: the count and the gaps. Behind Details: the method text (its live region is silent while hidden). Details
 * and `action` share one row. On a tall phone the words take their own line above it (the count alone beside both buttons does not
 * fit 390 px); on a short one (a phone held sideways, 500 px or less) they flow on, so a line with no gap stays one row.
 */
function FoldedStatus({ parts, action }: { parts: readonly Part[]; action: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const shown = parts.flatMap((p) => (p.keep ? [p.node] : p.split ? [p.split.keep] : []));
  const method = parts.flatMap((p) => (p.keep ? [] : [p.split ? p.split.fold : p.node]));
  return (
    <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1">
      <p role="status" className={`${STATUS} [@media(min-height:501px)]:basis-full`}>{shown.map((node, i) => <span key={i}>{node}</span>)}</p>
      {method.length > 0 ? (
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} className="min-h-11 rounded-none border-2 border-bone bg-panel px-3 text-[13px] font-semibold text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">
          Details
        </button>
      ) : null}
      {action}
      {method.length > 0 ? (
        <p id={id} role="status" hidden={!open} className={`${STATUS} basis-full`}>
          {method.map((node, i) => <span key={i}>{node}</span>)}
        </p>
      ) : null}
    </div>
  );
}

/** Decision 062: a member whose records could not be read in full is not drawn, so a missing box never reads as "none" (rule 5). */
export const heldBackLine = (n: number, plain: boolean): string =>
  plain
    ? `${plural(n, "senator", "senators")} not drawn: some of their records could not be read in full`
    : `${plural(n, "member", "members")} not drawn: a channel of their records could not be read, or was read only in part`;

/**
 * Rulings 1 and 2 (2026-12-18, decision 038): who a bill question draws is ranked by counts of forms, and the line says exactly
 * which counts, in either voice: first the forms with an activity naming the bill by number and by one of its titles, then every
 * form naming it. Each box is one client record; nothing here says which matters more, or why.
 */
export function rankedLine(r: RankedNotice, plain: boolean): string {
  const { method, gap, longer } = rankedPieces(r, plain);
  return `${gap ? `${method}; ${gap}` : method}${longer}`;
}

/**
 * Fix round 3 (rule 5), the ranking sentence on a folded phone line. Only part of the ranked set drawn ("4 of the 14"), or a count
 * lda.gov answered only in part: the whole sentence is the gap, in view. Otherwise the method words fold and only "K others not
 * drawn", rankedLine's own last clause, stays in view.
 */
function rankedPart(r: RankedNotice, plain: boolean): Part {
  const line = rankedLine(r, plain);
  if (r.partial === true || r.shown < r.of) return { node: line, keep: true };
  const { method, gap } = rankedPieces(r, plain);
  return { node: line, keep: false, split: gap === null ? undefined : { fold: method, keep: gap } };
}

/** rankedLine's three pieces: what is ranked and by what; the "not drawn" clause (null when none); the "lda.gov was busy" tail. */
function rankedPieces(r: RankedNotice, plain: boolean): { method: string; gap: string | null; longer: string } {
  // The model may draw only part of the ranked set (live CHIPS run: 4 of 12): then the line says which part, never "the top 4".
  // Everyone's words (concern 9, decision 039): a client record is one company's entry on the forms, and one company can have
  // several, so the plain line never calls them organizations.
  const [one, many, forms] = plain ? ["company or group on the forms", "companies and groups on the forms", "forms"] : ["client record", "client records", "filings"];
  const same = plain ? " (the same company can appear more than once)" : "";
  // Fix round 1: a count lda.gov was too busy to finish is drawn, but its numbers are of the filings it answered, never a total.
  const answered = r.partial ? (plain ? " lda.gov answered" : ` in the ${forms} lda.gov answered`) : "";
  const head = `${r.shown < r.of ? `${r.shown} of the ${r.of} ${many}` : r.shown === 1 ? `The 1 ${one}` : `The ${r.shown} ${many}`}${answered}${same}`;
  const bill = r.bill?.label ?? "this bill";
  const title = r.bill?.title ? `, such as the ${r.bill.title},` : "";
  // Rules review I6: records are ranked family by family, a family's forms summed, so the line says so.
  const family = plain
    ? "ranked in groups of similar names (names that match once case, punctuation and endings such as Inc are set aside), each group by its combined"
    : "ranked by name family (client records whose names match once case, punctuation and endings such as Inc are set aside), each family by its combined";
  const by = `${family} ${forms} that name ${bill} and one of its titles${title} in the same activity, then by ${plain ? "every form" : "all filings"} naming ${bill === "this bill" ? "it" : bill}`;
  const rest = r.others === 1 ? (plain ? "other" : "other client record") : plain ? "others" : "other client records";
  const longer = r.partial ? (plain ? "; lda.gov was busy, so the list may be longer" : "; lda.gov was busy, so there may be more filings than these") : "";
  return { method: `${head}, ${by}`, gap: r.others > 0 ? `${r.others} ${rest} not drawn` : null, longer };
}

const CUT_OFF: Record<Extract<StreamEvent, { type: "reply_cut_off" }>["reason"], string> = {
  no_done: "The reply was cut short before it finished, so some of it may be missing.",
  length: "The reply was cut short at its length limit, so some of it may be missing.",
  aborted: "The reply was cut short when the request stopped, so some of it may be missing.",
};

/** An error. Its Try again sends the request behind it once more (the notice's own retry key, use-investigation). */
/** `box`: the open box's name; its panel's error names it (Task 30b, e), so a failed panel never reads as the whole answer failing. */
function ErrorNotice({ message, retry, box }: { message: string; retry?: string; box?: string | null }) {
  const { onRetry } = useRecordContext();
  return (
    <div role="alert" className="flex flex-col gap-3 border-2 border-bone p-3">
      <p className={NOTE}>{box ? `The panel for ${box} did not finish. ${message}` : message}</p>
      {retry ? <button type="button" onClick={() => onRetry(retry)} className="min-h-11 self-start border-2 border-bone px-4 text-[13px] font-semibold uppercase tracking-[0.06em] text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">Try again</button> : null}
    </div>
  );
}

/** AI Gateway would not take the model call (fix 6c): no Try again, which would be refused the same way; the saved examples. */
function PausedNotice() {
  const id = useId();
  return (
    <div role="status" className="flex flex-col gap-3 border-2 border-bone p-3">
      <p id={id} className={NOTE}>Live answers are paused. Open a saved example below.</p>
      <SavedExamples labelledBy={id} />
    </div>
  );
}

function PanelNotice({ event: e, subject, retry, box }: { event: StreamEvent; subject: string; retry?: string; box?: string | null }) {
  switch (e.type) {
    case "could_not_check":
      return <CouldNotCheck source={e.source} retryAfterSec={e.retryAfterSec} />;
    case "no_records":
      return <NoRecords subject={subject} source={e.source} />;
    case "limit":
      return <p role="status" className={`${NOTE} border border-rule p-3`}>{e.message}</p>;
    case "reply_cut_off":
      return <p role="status" className={NOTE}>{CUT_OFF[e.reason]}</p>;
    case "repaired":
      return <p className="m-0 text-[13px] text-mute">Part of this reply did not fit the screen&apos;s rules and was repaired once.</p>;
    case "error":
      return <ErrorNotice message={e.message} retry={retry} box={box} />;
    case "model_paused":
      return <PausedNotice />;
    case "statement_dropped": // grouped by component below
    case "statements":
    case "link_dropped":
    case "node_capped":
    case "done":
    case "activity":
    case "panel_rows":
    case "source_wait": // the panel's loading line (Workspace)
    case "bill_scope": // BillScopeLine, at the top of the panel
    case "records_map": // MapStatus, on the map
    case "ranked": // MapStatus, on the map
    case "committee_map": // MapStatus, on the map
    case "committee_confirm": // the board's own PAC question
    case "committee_employers": // the employer picker draws it (EmployerPicker)
      return null;
    default: {
      const never: never = e;
      return never;
    }
  }
}

/** Items the panel could not draw, named by component, then the other panel notices in the order they came. */
export function PanelNotices({ notices, subject, failed = [], box = null }: { notices: readonly Notice[]; subject: string; failed?: readonly string[]; box?: string | null }) {
  const panel = notices.filter((n) => n.channel === "panel");
  const dropped = new Map([...droppedByComponent(panel)].map(([c, names]) => [c, names.size]));
  for (const c of failed) dropped.set(c, (dropped.get(c) ?? 0) + 1);
  // The same notice twice from one request shows once, where it first came; each keeps its own request's Try again.
  const shown = [...new Map(panel.map((n) => [`${n.retry ?? ""}|${JSON.stringify(n.event)}`, n])).values()];
  if (dropped.size === 0 && shown.every((n) => n.event.type === "statement_dropped" || n.event.type === "done")) return null;
  return (
    <div className="flex flex-col gap-3 px-6 pb-6">
      {[...dropped].map(([component, n]) => (
        <p key={component} role="status" className={NOTE}>
          {n === 1 ? "Could not show this item" : `Could not show ${n} items`} ({component})
        </p>
      ))}
      {shown.map((n, i) => <PanelNotice key={i} event={n.event} subject={subject} retry={n.retry} box={box} />)}
    </div>
  );
}
