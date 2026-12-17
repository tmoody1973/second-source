"use client";
// One figure in a 1px rule box (the stat grid in mockups 01 and 04): mono figure, label, a sub-line, then its records.
// A computed figure carries every filing it is counted from (sourceRefs); a single fact carries one (sourceRef).
import type { StatTileProps } from "@/lib/openui/evidence-schema";
import { SourceChip } from "./SourceChip";
import { SourceRefs } from "./SourceRefs";
import { LARGE_FIGURE, useEvidenceSize } from "./size";
import { MONO, NOTE, formatUsd } from "./style";
import { useWords } from "@/lib/plain/wording-context";

export function StatTile({ value, unit, label, sourceRef, sourceRefs, sub, tier }: StatTileProps) {
  const w = useWords();
  const figure = useEvidenceSize() === "large" ? `${MONO} ${LARGE_FIGURE} font-medium` : `${MONO} text-xl font-medium`;
  const usd = unit === "USD" && typeof value === "number";
  const shown = usd ? formatUsd(value) : typeof value === "number" ? value.toLocaleString("en-US") : value;
  return (
    <div className="flex h-full flex-col gap-1 border border-rule px-3 py-2.5 text-bone">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span data-figure className={figure}>{shown}</span>
        {usd || unit === "" ? null : <span className={NOTE}>{w(unit)}</span>}
      </p>
      <p className="text-[13px] font-semibold">{w(label)}</p>
      {sub ? <p className={NOTE}>{w(sub)}</p> : null}
      {sourceRefs && sourceRefs.length > 0 ? <SourceRefs refs={sourceRefs} /> : sourceRef ? <SourceChip sourceRef={sourceRef} label={sourceRef} tier={tier} /> : null}
    </div>
  );
}
