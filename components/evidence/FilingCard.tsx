"use client";
import type { FilingCardProps } from "@/lib/openui/evidence-schema";
import { SourceChip } from "./SourceChip";
import { BLOCK, H3, LABEL, NOTE } from "./style";

/** The visible heading is the filing in words; "One filing, in parts" stays as the card's accessible name. */
export function FilingCard({ filingRef, parts, title, tier }: FilingCardProps) {
  return (
    <section aria-label={`One filing, in parts${title ? `: ${title}` : ""}`} className={`${BLOCK} border border-rule p-3`}>
      <h3 className={H3}>{title ?? "Filing"}</h3>
      <dl className="flex flex-col gap-3 text-[13px]">
        {parts.map((p, i) => (
          <div key={`${p.label}-${i}`} className="flex flex-col gap-0.5">
            <dt className={LABEL}>{p.label}</dt>
            <dd>{p.value}</dd>
            {p.explain ? <dd className={NOTE}>{p.explain}</dd> : null}
          </div>
        ))}
      </dl>
      <SourceChip sourceRef={filingRef} label={filingRef} tier={tier} />
    </section>
  );
}
