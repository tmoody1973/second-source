"use client";
import type { TimelineProps } from "@/lib/openui/evidence-schema";
import { SourceChip } from "./SourceChip";
import { BLOCK, NOTE } from "./style";
import { useWords } from "@/lib/plain/wording-context";

const KIND_WORDS = { bill_action: "Bill action", vote: "Vote", filing: "Filing", donation: "Donation", other: "Event" } as const;

export function Timeline({ events, highlightRange }: TimelineProps) {
  const w = useWords();
  if (events.length === 0) return <div className={BLOCK}><p className="text-[13px] font-semibold">No records found</p></div>;
  const ordered = [...events].sort((a, b) => a.date.localeCompare(b.date));
  const inRange = (d: string) => highlightRange !== undefined && d >= highlightRange.from && d <= highlightRange.to;
  return (
    <div className={BLOCK}>
      <ol className="flex flex-col gap-3">
        {ordered.map((e, i) => (
          <li key={`${e.sourceRef}-${e.date}-${i}`} className={`flex flex-col gap-1 border-l-2 pl-3 ${inRange(e.date) ? "border-coral" : "border-rule"}`}>
            <span className="font-mono text-xs">{e.date}</span>
            <span className="text-[13px]">{w(e.label)}</span>
            <span className={NOTE}>
              {w(KIND_WORDS[e.kind])}
              {inRange(e.date) ? <> · <span>In highlighted range</span></> : null}
            </span>
            <SourceChip sourceRef={e.sourceRef} label={e.sourceLabel ?? e.sourceRef} tier={e.tier} />
          </li>
        ))}
      </ol>
    </div>
  );
}
