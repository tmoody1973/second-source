"use client";
// The source did not answer. This is not the same as "no records found" (data rule 1), so it has its own words and a Retry.
import type { CouldNotCheckProps } from "@/lib/openui/evidence-schema";
import { useRecordContext } from "@/lib/records/record-context";
import { SourceWords } from "@/lib/sources/names";
import { BLOCK, NOTE } from "./style";

export function CouldNotCheck({ source, retryAfterSec }: CouldNotCheckProps) {
  const { onRetry, canRetry = true } = useRecordContext();
  return (
    <div className={`${BLOCK} border border-rule p-3`}>
      <p className="text-[13px] font-semibold">Could not check</p>
      <p className={NOTE}>{SourceWords(source)} didn&apos;t answer.</p>
      <p className={NOTE}>
        Nothing is known yet: this is not the same as no records.
        {retryAfterSec !== undefined ? ` It asked for a wait: try again in about ${retryAfterSec} seconds.` : ""}
      </p>
      {canRetry ? <button type="button" onClick={() => onRetry(source)} className="min-h-11 self-start border-2 border-bone px-4 text-[13px] font-semibold uppercase tracking-[0.06em] text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">Try again</button> : null}
    </div>
  );
}
