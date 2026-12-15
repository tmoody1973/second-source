"use client";
// One figure in a 1px rule box (the stat grid in mockup 04): mono figure, 12px mute label, then the record.
import type { StatTileProps } from "@/lib/openui/evidence-schema";
import { SourceChip } from "./SourceChip";
import { MONO, NOTE } from "./style";

export function StatTile({ value, unit, label, sourceRef, tier }: StatTileProps) {
  return (
    <div className="flex flex-col gap-1 border border-rule px-3 py-2.5 text-bone">
      <p className="flex items-baseline gap-2">
        <span className={`${MONO} text-lg font-medium`}>{typeof value === "number" ? value.toLocaleString("en-US") : value}</span>
        <span className={NOTE}>{unit}</span>
      </p>
      <p className={NOTE}>{label}</p>
      <SourceChip sourceRef={sourceRef} label={sourceRef} tier={tier} />
    </div>
  );
}
