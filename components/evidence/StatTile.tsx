"use client";
// One figure in a 1px rule box (the stat grid in mockups 01 and 04): mono figure, label, a sub-line, then its records.
// A computed figure carries every filing it is counted from (sourceRefs); a single fact carries one (sourceRef).
// Task 30b: the figure is sized to its tile (a), pressing it shows its filings on the map (6), and it copies as a citation (7).
import type { StatTileProps } from "@/lib/openui/evidence-schema";
import { tileCitation } from "@/lib/panel/citation";
import { CopyCitation } from "./CopyCitation";
import { citedDay, useFigureContext } from "./figure-context";
import { openableUrl, SourceChip } from "./SourceChip";
import { useRecordContext } from "@/lib/records/record-context";
import { SourceRefs } from "./SourceRefs";
import { LARGE_FIGURE, useEvidenceSize } from "./size";
import { MONO, NOTE, formatUsd, formatUsdShort } from "./style";
import { useWords } from "@/lib/plain/wording-context";

/** The figure never runs out of its tile: at most its usual size, and smaller in a narrow tile (cqi: 1% of the tile's width). */
const FIT = { normal: "min(1.25rem, 11cqi)", large: "min(88px, 11cqi)" } as const;
const DATE = /^([A-Z][a-z]{2} \d{1,2}, \d{4}|\d{4}-\d{2}-\d{2})$/;

export function StatTile({ value, unit, label, sourceRef, sourceRefs, sub, tier }: StatTileProps) {
  const w = useWords();
  const size = useEvidenceSize();
  const { focus, toggle, accessed } = useFigureContext();
  const { recordFor } = useRecordContext();
  const urlFor = (r: string) => openableUrl(recordFor(r)?.url);
  const figure = size === "large" ? `${MONO} ${LARGE_FIGURE} font-medium` : `${MONO} text-xl font-medium`;
  const usd = unit === "USD" && typeof value === "number";
  const exact = usd ? formatUsd(value) : typeof value === "number" ? value.toLocaleString("en-US") : w(value);
  const short = usd ? formatUsdShort(value) : exact;
  const isDate = DATE.test(exact);
  const refs = sourceRefs && sourceRefs.length > 0 ? sourceRefs : sourceRef ? [sourceRef] : [];
  const what = `${exact}${usd || unit === "" ? "" : ` ${w(unit)}`}, ${w(label)}`;
  const key = `tile|${label}|${refs.join(",")}`;
  const pressed = focus?.key === key;
  // Broadcast's large tiles are read on air: no controls on them (COMPONENTS.md, presentation mode).
  const canShow = toggle !== undefined && refs.length > 0 && size !== "large";
  const body = (
    <>
      <span className="flex flex-wrap items-baseline gap-x-2">
        {short === exact ? (
          <span data-figure style={{ fontSize: FIT[size] }} className={`${figure} ${isDate ? "whitespace-nowrap" : "break-words"}`}>{exact}</span>
        ) : (
          // Inner parts are data-figure too, so the large frame leaves their size to the figure. The short figure for the eye; the exact one on hover (title), on keyboard focus and for a screen reader (sr-only).
          <span data-figure title={exact} style={{ fontSize: FIT[size] }} className={`${figure} whitespace-nowrap`}>
            <span data-figure aria-hidden="true" className="group-focus-visible:hidden">{short}</span>
            <span data-figure className="sr-only group-focus-visible:not-sr-only">{exact}</span>
          </span>
        )}
        {usd || unit === "" ? null : <span className={NOTE}>{w(unit)}</span>}
      </span>
      <span className="block text-[13px] font-semibold">{w(label)}</span>
      {sub ? <span className={`block ${NOTE}`}>{w(sub)}</span> : null}
    </>
  );
  return (
    <div className={`@container flex h-full flex-col gap-1 border px-3 py-2.5 text-bone ${pressed ? "border-coral" : "border-rule"}`}>
      {canShow ? (
        <button
          type="button"
          aria-pressed={pressed}
          onClick={() => toggle({ key, refs, what })}
          title={pressed ? "Clear the map (Esc)" : "Show its filings on the map"}
          className="group flex cursor-pointer flex-col gap-1 rounded-none text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
        >
          {body}
          <span className="sr-only">{pressed ? ". Shown on the map; press again or Escape to clear" : ". Show its filings on the map"}</span>
        </button>
      ) : (
        <div className="flex flex-col gap-1">{body}</div>
      )}
      {sourceRefs && sourceRefs.length > 0 ? <SourceRefs refs={sourceRefs} /> : sourceRef ? <SourceChip sourceRef={sourceRef} label={sourceRef} tier={tier} /> : null}
      {refs.length > 0 && size !== "large" ? <CopyCitation what={what} cite={() => tileCitation({ value, unit, label, sub, refs, accessed: citedDay(accessed), urlFor })} /> : null}
    </div>
  );
}
