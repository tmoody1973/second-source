"use client";
// Amounts or counts per name (the peer bars of mockup 01, plain CSS). Every value is written out; the bar is only its picture.
// Task 30b: pressing a bar shows its filings on the map (item 6), and each bar copies as a citation (item 7).
import type { BarsProps } from "@/lib/openui/evidence-schema";
import { barCitation } from "@/lib/panel/citation";
import { useRecordContext } from "@/lib/records/record-context";
import { CopyCitation } from "./CopyCitation";
import { citedDay, useFigureContext } from "./figure-context";
import { openableUrl } from "./SourceChip";
import { SourceRefs } from "./SourceRefs";
import { useEvidenceSize } from "./size";
import { BLOCK, LABEL, MONO, NOTE, formatMeasure } from "./style";
import { periodWords } from "@/lib/plain/summary";
import { useFreeWords, usePlain } from "@/lib/plain/wording-context";

export function Bars({ measure, unit, bars }: BarsProps) {
  const w = useFreeWords();
  const plain = usePlain();
  const { focus, toggle, accessed } = useFigureContext();
  const { recordFor } = useRecordContext();
  const controls = useEvidenceSize() !== "large"; // broadcast's large panel is read on air: no controls
  const urlFor = (r: string) => openableUrl(recordFor(r)?.url);
  // A bar's label is a name or a period: only a period is reworded, never a word inside a name (review I5).
  const label = (l: string): string => (plain ? periodWords(l) : l);
  if (bars.length === 0) return <div className={BLOCK}><p className="text-[13px] font-semibold">No records found</p></div>;
  const max = Math.max(...bars.map((b) => b.value), 0);
  return (
    <figure className={BLOCK}>
      <figcaption className={LABEL}>{w(measure)}</figcaption>
      <ul className="flex flex-col gap-2.5">
        {bars.map((b, i) => {
          const what = `${label(b.label)}: ${formatMeasure(b.value, unit)}`;
          const key = `bar|${measure}|${b.label}|${b.sourceRefs.join(",")}`;
          const pressed = focus?.key === key;
          const body = (
            <>
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate" title={b.label}>{label(b.label)}</span>
                <span className={`${MONO} shrink-0`}>{formatMeasure(b.value, unit)}</span>
              </span>
              <span aria-hidden="true" className="block h-2 bg-rule">
                <span className={`block h-2 ${i === 0 || pressed ? "bg-bone" : "bg-dim"}`} style={{ width: `${max > 0 ? Math.max(0, (b.value / max) * 100) : 0}%` }} />
              </span>
            </>
          );
          return (
            <li key={`${b.label}-${i}`} className="flex flex-col gap-1 text-[13px]">
              {toggle && controls ? (
                <button
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => toggle({ key, refs: b.sourceRefs, what })}
                  title={pressed ? "Clear the map (Esc)" : "Show its filings on the map"}
                  className={`flex cursor-pointer flex-col gap-1 rounded-none border-l-2 pl-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral ${pressed ? "border-coral" : "border-transparent"}`}
                >
                  {body}
                  <span className="sr-only">{pressed ? ". Shown on the map; press again or Escape to clear" : ". Show its filings on the map"}</span>
                </button>
              ) : (
                body
              )}
              <span className="flex flex-wrap items-baseline gap-x-2">
                {b.note ? <span className={NOTE}>{w(b.note)}</span> : null}
                <SourceRefs refs={b.sourceRefs} />
                {controls ? <CopyCitation what={what} cite={() => barCitation({ label: b.label, value: b.value, unit, measure, note: b.note, refs: b.sourceRefs, accessed: citedDay(accessed), urlFor })} /> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
