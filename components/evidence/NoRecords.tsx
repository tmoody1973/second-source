"use client";
// "No result is a result": the source answered and had nothing. Nothing is drawn on the map.
import type { NoRecordsProps } from "@/lib/openui/evidence-schema";
import { BLOCK, NOTE } from "./style";

export function NoRecords({ subject, source }: NoRecordsProps) {
  return (
    <div className={BLOCK}>
      <p className="text-[13px] font-semibold uppercase tracking-wider">No records found</p>
      <p className={NOTE}>for {subject} in {source}. Nothing is drawn on the map for it.</p>
    </div>
  );
}
