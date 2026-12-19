"use client";
// The labelled blocks under the board's table, each never added to anything: shared joint committees, rows set apart, and joint
// committees FEC links to no member (closed; the label and a count on the closed line, never a sum there, decision 056). The
// sentences are the builder's; the few headings here only name what each block is.
import type { BoardLabels, CommitteeBoardProps, SharedCommittee } from "@/lib/openui/committee-board-schema";
import { H3, NOTE } from "../style";
import { CellView, Figure, unchecked } from "./Cell";

type P = CommitteeBoardProps;
const BLOCK = "flex flex-col gap-2 border-t border-rule pt-4";
const ITEM = "flex flex-col gap-1 border border-rule p-2.5";
const Unchecked = ({ note, labels }: { note: string; labels: BoardLabels }) => <p className="m-0 text-[13px] font-semibold text-bone">{unchecked(note, labels)}</p>;

function SharedItem({ c, labels }: { c: SharedCommittee; labels: BoardLabels }) {
  return (
    <li className={ITEM}>
      <span className="text-[13px] font-semibold text-bone">{`${c.name} (${c.committeeId})`}</span>
      <span className={NOTE}>{`Transferred to the committees of ${c.membersTransferredTo} members`}</span>
      <CellView cell={c.cell} labels={labels} />
      {c.memo ? (
        <span className="flex flex-col items-start gap-1 border-t border-rule pt-1.5">
          <span className={`${NOTE} font-mono uppercase tracking-[0.06em]`}>memo lines, not counted</span>
          <Figure cell={{ ...c.memo, unlinkedRows: 0 }} labels={labels} />
        </span>
      ) : null}
    </li>
  );
}

export function Shared({ p }: { p: P }) {
  const { label, note, result } = p.shared;
  return (
    <section aria-labelledby="board-shared" className={BLOCK}>
      <h3 id="board-shared" className={`${H3} m-0 first-letter:uppercase`}>{label}</h3>
      <p className={`m-0 ${NOTE}`}>{note}</p>
      {result.kind === "could_not_check" ? <Unchecked note={result.note} labels={p.labels} /> : null}
      {result.kind === "checked" && result.committees.length === 0 ? <CellView cell={{ kind: "none", partial: result.partial }} labels={p.labels} /> : null}
      {result.kind === "checked" && result.committees.length > 0 ? (
        <>
          {result.partial ? <p className={`m-0 ${NOTE}`}>{p.labels.partial}</p> : null}
          <ul className="m-0 flex list-none flex-col gap-2 p-0">{result.committees.map((c) => <SharedItem key={c.committeeId} c={c} labels={p.labels} />)}</ul>
        </>
      ) : null}
    </section>
  );
}

const KIND_WORDS = { memo: "memo lines", before_named: "dated before the lobbyist was first named" } as const;

export function Apart({ p }: { p: P }) {
  if (p.apart.lines.length === 0) return null;
  const columnWords = (c: P["apart"]["lines"][number]["column"]) => (c === "viaJoint" ? p.labels.viaJoint : p.columns.find((x) => x.key === c)?.heading ?? c);
  return (
    <section aria-labelledby="board-apart" className={BLOCK}>
      <h3 id="board-apart" className={`${H3} m-0`}>Listed apart</h3>
      <p className={`m-0 ${NOTE}`}>{p.apart.note}</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {p.apart.lines.map((l, i) => (
          <li key={`${l.bioguideId}-${l.column}-${l.kind}-${l.type ?? ""}-${i}`} className={ITEM}>
            <span className="text-[13px] font-semibold text-bone">{l.name}</span>
            <span className={NOTE}>{`${columnWords(l.column)} · ${l.kind === "other_type" ? (l.type ?? "other item type") : KIND_WORDS[l.kind]}`}</span>
            <Figure cell={{ ...l, unlinkedRows: 0 }} labels={p.labels} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Closed by default; the closed line is the label and the count only (with the partial words when the read was cut short, so a
 *  count from part of the records never looks complete). The caveat with the same words is not repeated above. */
export function Unattributed({ p }: { p: P }) {
  const { label, note, result } = p.details.unattributed;
  const count = result.kind === "checked" ? `${result.committeeCount}${result.partial ? ` · ${p.labels.partial}` : ""}` : p.labels.couldNotCheck;
  return (
    <details className="border-t border-rule pt-4">
      <summary className={`${H3} min-h-11 cursor-pointer py-2`}>{`${label}: ${count}`}</summary>
      <div className="flex flex-col gap-2 pt-1">
        <p className={`m-0 ${NOTE}`}>{note}</p>
        {result.kind === "could_not_check" ? <Unchecked note={result.note} labels={p.labels} /> : null}
        {result.kind === "checked" && result.partial ? <p className={`m-0 ${NOTE}`}>{p.labels.partial}</p> : null}
        {result.kind === "checked" ? (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {result.committees.map((c) => (
              <li key={c.committeeId} className={ITEM}>
                <span className="text-[13px] font-semibold text-bone">{`${c.committeeName} (${c.committeeId})`}</span>
                <Figure cell={c} labels={p.labels} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </details>
  );
}
