"use client";
// The source did not answer. This is not the same as "no records found" (data rule 1), so it has its own words and a Retry.
import type { CouldNotCheckProps } from "@/lib/openui/evidence-schema";
import { useRecordContext } from "@/lib/records/record-context";
import { BLOCK, NOTE } from "./style";

export function CouldNotCheck({ source, retryAfterSec }: CouldNotCheckProps) {
  const { onRetry } = useRecordContext();
  return (
    <div className={`${BLOCK} border border-rule p-3`}>
      <p className="text-[13px] font-semibold">Could not check {source}</p>
      <p className={NOTE}>
        The source did not answer, so nothing is known yet.
        {retryAfterSec !== undefined ? ` It asked for a wait: try again in about ${retryAfterSec} seconds.` : ""}
      </p>
      <button type="button" onClick={() => onRetry(source)} className="min-h-11 self-start border-2 border-bone px-4 text-[13px] font-semibold uppercase tracking-[0.06em] text-bone">Retry</button>
    </div>
  );
}
