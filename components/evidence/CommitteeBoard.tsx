"use client";
// The committee board: one committee's seats against one company's money records, in three columns that are never added
// (spec docs/superpowers/specs/2026-12-18-committee-board-design.md). Every value and sentence is the server's, written by the
// pure builder (lib/money/board) from records already read; the model never writes this component (lib/ask/leads.ts drops one).
// Pure presentation: no fetch, no model call. Rows stay alphabetical unless the person sorts a column; every figure opens its
// filings; "could not check" is never "no records found" or $0 (rule 5); records and dates only (rule 4).
import { useMemo, type ReactNode } from "react";
import type { CommitteeBoardProps } from "@/lib/openui/committee-board-schema";
import { RecordProvider, useRecordContext } from "@/lib/records/record-context";
import { Apart, Shared, Unattributed } from "./committee-board/Blocks";
import { HowCounted } from "./committee-board/HowCounted";
import { PacQuestion, type OnPacAnswer } from "./committee-board/PacQuestion";
import { useBoardSession } from "./committee-board/session";
import { BoardTable } from "./committee-board/Table";
import { BADGE, LABEL, NOTE } from "./style";

export type { OnPacAnswer, PacAnswerEvent } from "./committee-board/PacQuestion";
export { BoardSessionProvider, type BoardSession } from "./committee-board/session";
export type CommitteeBoardViewProps = CommitteeBoardProps & { onPacAnswer?: OnPacAnswer };

/** Every filing address the props carry, by ref: the board's rows bring their own (the builder read them from the record). */
function addresses(v: unknown, out = new Map<string, string>()): Map<string, string> {
  if (Array.isArray(v)) v.forEach((x) => addresses(x, out));
  else if (v !== null && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o.ref === "string" && typeof o.url === "string") out.set(o.ref, o.url);
    Object.values(o).forEach((x) => addresses(x, out));
  }
  return out;
}

/** The board's own addresses first, then whatever the workspace's record cache knows. SourceChip reads them as it always does. */
function OwnRecords({ p, children }: { p: CommitteeBoardProps; children: ReactNode }) {
  const outer = useRecordContext();
  const urls = useMemo(() => addresses(p), [p]);
  const value = useMemo(() => ({ ...outer, recordFor: (ref: string) => { const url = urls.get(ref); return url ? { url } : outer.recordFor(ref); } }), [outer, urls]);
  return <RecordProvider value={value}>{children}</RecordProvider>;
}

/** What each column counts. Before a person says yes, the PAC's line is its waiting (or not-confirmed) words, not "as the PAC filed it". */
function ColumnKey({ p }: { p: CommitteeBoardProps }) {
  const pacWords = p.pacQuestion.answer === "yes" ? null : p.pacQuestion.answer === "no" ? p.labels.notConfirmed : p.labels.waiting;
  return (
    <dl className="m-0 grid gap-x-3 gap-y-1.5 text-[13px] sm:grid-cols-[auto_1fr]">
      {p.columns.map((c) => (
        <div key={c.key} className="contents">
          <dt className="font-semibold text-bone">
            {c.heading}
            {c.tag ? <span className={`${BADGE} ml-2 normal-case`}>{c.tag}</span> : null}
          </dt>
          <dd className="m-0 mb-1 text-mute sm:mb-0">{c.key === "pac" && pacWords ? pacWords : c.says}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A saved copy's board (decision 063): the PAC answer in the builder's words for a reader who did not give it, never "you". */
function savedView(p: CommitteeBoardProps): CommitteeBoardProps {
  const caveat = (key: string) => (key === "pac_unconfirmed" || key === "pac_declined") && p.saved.pacCaveat !== null;
  return {
    ...p,
    pacQuestion: { ...p.pacQuestion, answerText: p.saved.answerText },
    labels: { ...p.labels, waiting: p.saved.waiting, notConfirmed: p.saved.notConfirmed },
    caveats: p.caveats.map((c) => (caveat(c.key) ? { ...c, text: p.saved.pacCaveat as string } : c)),
  };
}

export function CommitteeBoard({ onPacAnswer, ...props }: CommitteeBoardViewProps) {
  const session = useBoardSession();
  const p = session.saved ? savedView(props) : props;
  const onAnswer = session.saved ? undefined : (onPacAnswer ?? session.onPacAnswer); // a saved copy answers nothing
  const title = p.committee.name ?? p.committee.code;
  const notes = p.caveats.filter((c) => c.key !== "unattributed"); // its block carries the same label and line (Unattributed)
  return (
    <OwnRecords p={p}>
      <section aria-label={`Committee board: ${title}`} className="flex flex-col gap-4 border-2 border-bone bg-panel p-4 text-bone">
        <header className="flex flex-col gap-1.5">
          <p className={`${LABEL} m-0`}>{`Committee board · ${p.committee.code}`}</p>
          <h3 className="m-0 text-[22px] leading-[1.1]">{title}</h3>
          <p className="m-0 text-[14px] text-mute">{`${p.company.label} · records dated ${p.since} on`}</p>
        </header>
        <PacQuestion p={p} onAnswer={onAnswer} />
        <BoardTable p={p} title={title} />
        <ColumnKey p={p} />
        {notes.length > 0 ? (
          <ul aria-label="Notes on these figures" className="m-0 flex list-none flex-col gap-1 p-0">
            {notes.map((c) => <li key={c.key} className={NOTE}>{c.text}</li>)}
          </ul>
        ) : null}
        <Shared p={p} />
        <Apart p={p} />
        <Unattributed p={p} />
        <HowCounted p={p} />
        <footer className="flex flex-col gap-1 border-t border-rule pt-4">
          {p.footer.lines.map((l) => <p key={l} className={`m-0 ${NOTE}`}>{l}</p>)}
        </footer>
      </section>
    </OwnRecords>
  );
}
