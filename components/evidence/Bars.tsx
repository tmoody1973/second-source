"use client";
// Amounts or counts per name (the peer bars of mockup 01, plain CSS). Every value is written out; the bar is only its picture.
import type { BarsProps } from "@/lib/openui/evidence-schema";
import { SourceRefs } from "./SourceRefs";
import { BLOCK, LABEL, MONO, NOTE, formatMeasure } from "./style";
import { periodWords } from "@/lib/plain/summary";
import { useFreeWords, usePlain } from "@/lib/plain/wording-context";

export function Bars({ measure, unit, bars }: BarsProps) {
  const w = useFreeWords();
  const plain = usePlain();
  // A bar's label is a name or a period: only a period is reworded, never a word inside a name (review I5).
  const label = (l: string): string => (plain ? periodWords(l) : l);
  if (bars.length === 0) return <div className={BLOCK}><p className="text-[13px] font-semibold">No records found</p></div>;
  const max = Math.max(...bars.map((b) => b.value), 0);
  return (
    <figure className={BLOCK}>
      <figcaption className={LABEL}>{w(measure)}</figcaption>
      <ul className="flex flex-col gap-2.5">
        {bars.map((b, i) => (
          <li key={`${b.label}-${i}`} className="flex flex-col gap-1 text-[13px]">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate" title={b.label}>{label(b.label)}</span>
              <span className={`${MONO} shrink-0`}>{formatMeasure(b.value, unit)}</span>
            </span>
            <span aria-hidden="true" className="block h-2 bg-rule">
              <span className={`block h-2 ${i === 0 ? "bg-bone" : "bg-dim"}`} style={{ width: `${max > 0 ? Math.max(0, (b.value / max) * 100) : 0}%` }} />
            </span>
            <span className="flex flex-wrap items-baseline gap-x-2">
              {b.note ? <span className={NOTE}>{w(b.note)}</span> : null}
              <SourceRefs refs={b.sourceRefs} />
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
