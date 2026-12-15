"use client";
// One subject against its peers on one named measure. Every value is also written as text; the bar is only a picture of it.
import type { PeerComparisonProps } from "@/lib/openui/evidence-schema";
import { SourceChip } from "./SourceChip";
import { BLOCK, CELL, HEAD, MONO, TABLE, formatMeasure } from "./style";

export function PeerComparison({ subject, peers, measure, unit }: PeerComparisonProps) {
  const entries = [{ ...subject, isSubject: true }, ...peers.map((p) => ({ ...p, isSubject: false }))];
  const max = Math.max(...entries.map((e) => e.value), 0);
  return (
    <div className={BLOCK}>
      <table className={TABLE}>
        <caption className="pb-2 text-left text-xs font-semibold uppercase tracking-wider text-mute">{measure}</caption>
        <thead>
          <tr>
            <th scope="col" className={HEAD}>Name</th>
            <th scope="col" className={HEAD}>Value</th>
            <th scope="col" className={HEAD}>Source</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e, i) => (
            <tr key={`${e.sourceRef}-${i}`}>
              <th scope="row" className={`${CELL} font-normal`}>
                {e.label}
                {e.isSubject ? <span className="block text-xs text-mute">subject</span> : null}
                <span aria-hidden="true" className="mt-1 block h-2 bg-rule"><span className={`block h-2 ${e.isSubject ? "bg-coral" : "bg-bone"}`} style={{ width: `${max > 0 ? Math.max(0, (e.value / max) * 100) : 0}%` }} /></span>
              </th>
              <td className={`${CELL} ${MONO}`}>{formatMeasure(e.value, unit)}</td>
              <td className={CELL}><SourceChip sourceRef={e.sourceRef} label={e.sourceRef} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
