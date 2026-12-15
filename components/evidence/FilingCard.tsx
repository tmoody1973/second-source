"use client";
import type { FilingCardProps } from "@/lib/openui/evidence-schema";
import { SourceChip } from "./SourceChip";
import { BLOCK, H3, NOTE } from "./style";

export function FilingCard({ filingRef, parts, tier }: FilingCardProps) {
  return (
    <div className={BLOCK}>
      <h3 className={H3}>One filing, in parts</h3>
      <dl className="flex flex-col gap-3 text-[13px]">
        {parts.map((p, i) => (
          <div key={`${p.label}-${i}`} className="flex flex-col gap-0.5">
            <dt className="text-xs font-semibold uppercase tracking-wider text-mute">{p.label}</dt>
            <dd>{p.value}</dd>
            {p.explain ? <dd className={NOTE}>{p.explain}</dd> : null}
          </div>
        ))}
      </dl>
      <SourceChip sourceRef={filingRef} label={filingRef} tier={tier} />
    </div>
  );
}
