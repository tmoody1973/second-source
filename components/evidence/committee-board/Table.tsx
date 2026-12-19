"use client";
// The board's table: one row per seat, three columns never added. Each column header is a sort button (a view the person picks,
// never the default; pressing it again goes back to alphabetical). The table scrolls sideways inside a focusable region, with the
// member column kept in view, so a phone reaches every column from the keyboard or by touch.
import { useState } from "react";
import type { BoardRow, CommitteeBoardProps } from "@/lib/openui/committee-board-schema";
import { BADGE, CELL, HEAD, NOTE } from "../style";
import { CellView } from "./Cell";
import { sortRows, type SortKey } from "./sort";

type Column = CommitteeBoardProps["columns"][number];

const SORT_BTN =
  "inline-flex min-h-11 items-center gap-1 text-left font-mono text-xs font-bold uppercase tracking-[0.06em] text-bone underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";
// The inset line is the scroll edge: what scrolls under the member column reads as cut off, not as stray marks.
const STICKY = "sticky left-0 z-[1] bg-panel shadow-[inset_-1px_0_0_var(--rule)]";

function SortHead({ label, by, active, onSort, tag, first = false }: { label: string; by: SortKey; active: boolean; onSort: (k: SortKey) => void; tag?: string | null; first?: boolean }) {
  const order = by === "name" ? "ascending" : "descending";
  return (
    <th scope="col" aria-sort={active ? order : undefined} className={`${HEAD} ${first ? `${STICKY} w-[6.5rem]` : "min-w-[6rem]"}`}>
      <button type="button" onClick={() => onSort(by)} aria-label={`Sort by ${label}`} className={SORT_BTN}>
        <span>{label}</span>
        <span aria-hidden="true" className={active ? "text-coral" : "text-mute"}>{active ? (by === "name" ? "↑" : "↓") : "↕"}</span>
      </button>
      {tag ? <span className="mt-1 block"><span className={`${BADGE} normal-case`}>{tag}</span></span> : null}
    </th>
  );
}

function Seat({ r }: { r: BoardRow }) {
  const where = [r.party, r.state].filter((x): x is string => x !== null).join(" · ");
  return (
    <th scope="row" className={`${CELL} ${STICKY} text-left font-normal`}>
      <span className="block text-[13px] font-semibold text-bone">{r.name}</span>
      {where ? <span className={`block ${NOTE}`}>{where}</span> : null}
      {r.title ? <span className={`block ${NOTE}`}>{r.title}</span> : null}
    </th>
  );
}

/** The employee column: the member's own committees, then the via-joint line by each joint committee's own name, never summed. */
function Employees({ r, labels }: { r: BoardRow; labels: CommitteeBoardProps["labels"] }) {
  const via = r.viaJoint;
  const show = via.cell.kind !== "none" || via.cell.partial === true;
  return (
    <td data-column="employees" className={CELL}>
      <CellView cell={r.employees} labels={labels} />
      {show ? (
        <span className="mt-2 flex flex-col items-start gap-1 border-t border-rule pt-2">
          <span className={`${NOTE} font-mono uppercase tracking-[0.06em]`}>{labels.viaJoint}</span>
          {via.committees.map((c) => <span key={c.committeeId} className="text-xs text-bone">{`${c.name} (${c.committeeId})`}</span>)}
          <CellView cell={via.cell} labels={labels} />
        </span>
      ) : null}
    </td>
  );
}

export function BoardTable({ p, title }: { p: CommitteeBoardProps; title: string }) {
  const [sort, setSort] = useState<SortKey>("name");
  const onSort = (k: SortKey) => setSort((now) => (k === now || k === "name" ? "name" : k));
  const col = (k: Column["key"]) => p.columns.find((c) => c.key === k) as Column;
  const sortedBy = sort === "name" ? null : col(sort).heading;
  return (
    <div className="flex flex-col gap-2">
      <div role="region" aria-label={`${title}: one row per seat`} tabIndex={0} className="scroll-hint-x overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">
        <table aria-label={title} className="w-full min-w-[24.5rem] border-collapse text-left text-[13px]">
          <thead>
            <tr>
              <SortHead label="Member" by="name" active={sort === "name"} onSort={onSort} first />
              {(["employees", "pac", "lobbyists"] as const).map((k) => (
                <SortHead key={k} label={col(k).heading} by={k} active={sort === k} onSort={onSort} tag={col(k).tag} />
              ))}
            </tr>
          </thead>
          <tbody>
            {sortRows(p.rows, sort).map((r) => (
              <tr key={r.bioguideId} data-seat={r.bioguideId}>
                <Seat r={r} />
                <Employees r={r} labels={p.labels} />
                <td data-column="pac" className={CELL}><CellView cell={r.pac} labels={p.labels} /></td>
                <td data-column="lobbyists" className={CELL}><CellView cell={r.lobbyists} labels={p.labels} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={`m-0 sm:hidden ${NOTE}`}>Scroll the table sideways to see every column.</p>
      <p role="status" className={NOTE}>{sortedBy ? `Sorted by ${sortedBy}. Not a ranking. Press it again for the alphabetical order.` : ""}</p>
    </div>
  );
}
