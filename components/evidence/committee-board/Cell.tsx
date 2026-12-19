"use client";
// One board cell in words: a figure with every counted row behind it, "no records found", "could not check" with its reason,
// or the PAC's waiting and not-confirmed states. Every sentence is the builder's (props.labels, a cell's note); a figure whose
// rows all lack a filing link is never drawn as "$0" (decision 060: it says how many rows were found and not counted).
import type { BoardCell, BoardLabels, BoardSourceRow, LobbyistsCell, PacCell } from "@/lib/openui/committee-board-schema";
import { SourceChip } from "../SourceChip";
import { BADGE, MONO, NOTE, formatUsd } from "../style";

export type FigureCell = Extract<BoardCell | PacCell, { kind: "figure" }>;

const Words = ({ text, strong = false }: { text: string; strong?: boolean }) => (
  <span className={`block text-[13px] ${strong ? "font-semibold text-bone" : "text-bone"}`}>{text}</span>
);

/** The filings behind a figure: one chip, or a count that opens to every row with its date, amount and link. */
export function Rows({ rows }: { rows: readonly BoardSourceRow[] }) {
  const [only] = rows;
  if (rows.length === 0) return null;
  if (rows.length === 1 && only) return <SourceChip sourceRef={only.ref} label={only.label} date={only.date ?? undefined} />;
  return (
    <details className="text-xs">
      <summary className="min-h-11 cursor-pointer py-3 font-mono text-coral underline underline-offset-2">{`${rows.length} filings`}</summary>
      <ul className="mt-1 flex flex-col gap-1">
        {rows.map((r) => (
          <li key={r.ref}>
            <SourceChip sourceRef={r.ref} label={`${formatUsd(r.amountUsd)}, ${r.label}`} date={r.date ?? undefined} />
          </li>
        ))}
      </ul>
    </details>
  );
}

/** A channel's own sum and its rows. No amount when nothing was counted: the unlinked count says what was found. Cells and shared
 *  committees with nothing found arrive as the builder's `none`; the fallback below is reached only by an unattributed committee
 *  whose rows are all memo lines, and says so in the builder's words rather than draw a bare $0. */
export function Figure({ cell, labels }: { cell: Omit<FigureCell, "kind" | "recipients">; labels: BoardLabels }) {
  if (cell.rowCount === 0 && cell.unlinkedRows === 0) return <Words text={cell.partial ? labels.partialNone : labels.none} />;
  return (
    <span className="flex flex-col items-start gap-1">
      {cell.rowCount > 0 ? <span className={`${MONO} text-[14px] text-bone`}>{formatUsd(cell.amountUsd)}</span> : null}
      {cell.partial ? <span className={NOTE}>{labels.partial}</span> : null}
      {cell.unlinkedRows > 0 ? <span className={NOTE}>{`${labels.unlinked}: ${cell.unlinkedRows}`}</span> : null}
      <Rows rows={cell.sourceRefs} />
    </span>
  );
}

/** A could-not-check note already opens with "Could not check" (lib/money/board/words.ts); if one ever does not, the label leads.
 *  Every could-not-check on the board, cell or block, goes through this. */
export const unchecked = (note: string, labels: BoardLabels) =>
  note.toLowerCase().startsWith(labels.couldNotCheck.toLowerCase()) ? note : `${labels.couldNotCheck}: ${note}`;

export function CellView({ cell, labels }: { cell: BoardCell | PacCell | LobbyistsCell; labels: BoardLabels }) {
  switch (cell.kind) {
    case "figure":
      return (
        <span className="flex flex-col items-start gap-1">
          <Figure cell={cell} labels={labels} />
          {"recipients" in cell && cell.sourceRefs.length > 1 // one row: its chip already names the receiving committee
            ? cell.recipients.map((r) => (
                <span key={r.committeeId} className={NOTE}>
                  {`${r.name} (${r.committeeId})`}
                  {r.sponsoredByMember ? <span className={`${BADGE} ml-1 normal-case`}>{labels.sponsored}</span> : null}
                </span>
              ))
            : null}
        </span>
      );
    case "none":
      return <Words text={cell.partial ? labels.partialNone : labels.none} />;
    case "could_not_check":
      return <Words text={unchecked(cell.note, labels)} strong />;
    case "waiting_for_confirmation":
      return <Words text={labels.waiting} />;
    case "not_confirmed":
      return <Words text={labels.notConfirmed} />;
    case "no_pac":
      return <Words text={labels.noPac} />;
    case "not_counted": // decision 067: client records like the company's wait for a person, so this is never "no records found"
      return <Words text={labels.notCounted} />;
  }
}
