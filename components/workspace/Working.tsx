"use client";
// "Working on it" (Task 29): while the first answer streams, the question and a list of what is really happening, built only
// from the stream's events (lib/workspace/work-log.ts). When the answer ends it folds to one line that opens the same list.
// No spinner, bar or animation, so there is nothing for reduced motion to stop; new rows are announced politely, and the
// ticking clock sits outside the announced list.
import { useEffect, useState } from "react";
import { workRows, workSummary, type RowState, type WorkLog, type WorkRow } from "@/lib/workspace/work-log";

const TAG: Record<RowState, string> = { waiting: "Waiting", running: "Now", done: "Done", none: "Done", could_not_check: "Not checked", failed: "Stopped" };
const LIST = "What has happened so far";

/** ms since the question was sent, ticking once a second while `live`. */
function useElapsed(t0: number, live: boolean): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(id);
  }, [live]);
  return Math.max(0, now - t0);
}

function Row({ row }: { row: WorkRow }) {
  const active = row.state === "running";
  return (
    <li className={`flex items-baseline gap-3 border-l-2 py-1 pl-3 text-[13px] ${active ? "border-coral text-bone" : row.state === "waiting" ? "border-rule text-mute" : "border-rule text-bone"}`}>
      <span className="w-20 shrink-0 font-mono text-xs uppercase tracking-[0.06em] text-mute">{TAG[row.state]}</span>
      <span className="min-w-0 flex-1">{row.label}</span>
      {row.elapsed ? <span className="shrink-0 font-mono text-xs text-mute">{row.elapsed}</span> : null}
    </li>
  );
}

function List({ rows }: { rows: readonly WorkRow[] }) {
  return (
    <ol aria-label={LIST} aria-live="polite" aria-relevant="additions" className="m-0 flex list-none flex-col gap-1 p-0">
      {rows.map((r) => <Row key={r.key} row={r} />)}
    </ol>
  );
}

export function Working({ log }: { log: WorkLog }) {
  const live = log.phase === "running";
  const elapsed = useElapsed(log.t0, live);
  const rows = workRows(log, live ? elapsed : (log.endMs ?? elapsed));
  if (live) {
    return (
      <section aria-label="Working on it" className="flex flex-col gap-3 border-b border-rule p-6">
        <p className="m-0 font-mono text-xs font-bold uppercase tracking-[0.08em] text-mute">Working on it · {Math.floor(elapsed / 1000)} s</p>
        <p className="m-0 text-[15px] text-bone">{log.question}</p>
        <List rows={rows} />
      </section>
    );
  }
  return (
    <details className="border-b border-rule px-6 py-3">
      <summary className="flex min-h-11 cursor-pointer items-center font-mono text-xs uppercase tracking-[0.06em] text-mute">
        {workSummary(log)} · {log.phase === "failed" ? "see what ran" : "see how"}
      </summary>
      <div className="pt-2 pb-3"><List rows={rows} /></div>
    </details>
  );
}
