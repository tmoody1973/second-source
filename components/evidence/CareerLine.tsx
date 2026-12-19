"use client";
// A person's posts as listed on filings. A missing date is said to be missing, never filled in.
import type { CareerLineProps } from "@/lib/openui/evidence-schema";
import { SourceChip } from "./SourceChip";
import { BLOCK, NOTE } from "./style";

export function CareerLine({ posts }: CareerLineProps) {
  if (posts.length === 0) return <div className={BLOCK}><p className="text-[13px] font-semibold">No records found</p></div>;
  const ordered = [...posts].sort((a, b) => (a.from ?? "9999").localeCompare(b.from ?? "9999"));
  return (
    <div className={BLOCK}>
      <ol className="flex flex-col gap-3">
        {ordered.map((p, i) => (
          <li key={`${p.sourceRef}-${p.title}-${i}`} className="flex flex-col gap-1 border-l-2 border-rule pl-3">
            <span className="font-mono text-xs">{p.from ?? "no start date filed"} to {p.to ?? "no end date filed"}</span>
            <span className="text-[13px] font-semibold">{p.employer}</span>
            <span className={NOTE}>{p.title}</span>
            <SourceChip sourceRef={p.sourceRef} label={p.sourceLabel ?? p.sourceRef} tier={p.tier} />
          </li>
        ))}
      </ol>
    </div>
  );
}
