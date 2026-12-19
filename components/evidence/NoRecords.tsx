"use client";
// "No result is a result": the source answered and had nothing. Nothing is drawn on the map.
import type { NoRecordsProps } from "@/lib/openui/evidence-schema";
import { sourceWords } from "@/lib/sources/names";
import { BLOCK, NOTE } from "./style";

export function NoRecords({ subject, source }: NoRecordsProps) {
  return (
    <div className={`${BLOCK} border border-rule p-3`}>
      <p className="text-[13px] font-semibold">No records found</p>
      <p className={NOTE}>for {subject} in {sourceWords(source)}. Nothing is drawn on the map for it.</p>
    </div>
  );
}
