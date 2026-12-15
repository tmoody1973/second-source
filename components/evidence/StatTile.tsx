"use client";
import type { StatTileProps } from "@/lib/openui/evidence-schema";
import { SourceChip } from "./SourceChip";
import { BLOCK, MONO, NOTE } from "./style";

export function StatTile({ value, unit, label, sourceRef, tier }: StatTileProps) {
  return (
    <div className={BLOCK}>
      <p className={`${MONO} text-2xl font-bold`}>{typeof value === "number" ? value.toLocaleString("en-US") : value}</p>
      <p className="text-xs uppercase tracking-wider text-mute">{unit}</p>
      <p className="text-[13px]">{label}</p>
      <p className={NOTE}><SourceChip sourceRef={sourceRef} label={sourceRef} tier={tier} /></p>
    </div>
  );
}
