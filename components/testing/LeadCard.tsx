"use client";
// One lead in plain words (mockups 02 and 09): headline, what it rests on, and "Rule these out first" above its checks.
// A dropped lead stays on screen, greyed, with the check and record that dropped it (rule 6).
import { useState } from "react";
import { SourceChip } from "@/components/evidence/SourceChip";
import type { LeadCardProps, RunCheckResult } from "@/lib/openui/testing-schema";
import { CoverageList } from "@/components/web/CoverageList";
import { CheckSteps } from "./CheckSteps";
import { VerdictChip } from "./VerdictChip";
import { useFreeWords } from "@/lib/plain/wording-context";

export const LEAD_FOOTER = "This screen shows records and dates. It does not say why anyone acted, or that anything was improper.";

export function LeadCard({ leadId, headline, patternName, evidenceRefs, status, steps, droppedBy }: LeadCardProps) {
  // The server's verdict after each check replaces the status the card arrived with.
  const w = useFreeWords(); // a hunt's headline carries names from the records (review I5)
  const [live, setLive] = useState<Pick<NonNullable<RunCheckResult["lead"]>, "status" | "droppedBy"> | null>(null);
  const shownStatus = live?.status ?? status;
  const shownDropped = live ? live.droppedBy : droppedBy;
  const dropper = shownStatus === "dropped" && shownDropped ? steps.find((s) => s.id === shownDropped.checkId) : undefined;
  const dropped = shownStatus === "dropped";

  return (
    <article data-status={shownStatus} data-lead-id={leadId} className={`flex flex-col gap-4 ${dropped ? "border border-dim p-4 text-mute" : "text-bone"}`}>
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="m-0 font-mono text-xs font-bold uppercase tracking-[0.08em] text-mute">Lead · {patternName}</p>
          <h3 className={`mt-1 font-sans text-[17px] font-semibold normal-case leading-snug ${dropped ? "text-mute" : "text-bone"}`}>{w(headline)}</h3>
        </div>
        <VerdictChip status={shownStatus} reason={dropper?.question} />
      </header>
      {evidenceRefs.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <p className="m-0 text-[13px] font-semibold">What this rests on</p>
          <p className="m-0 flex flex-wrap gap-x-3 gap-y-1">{evidenceRefs.map((r) => <SourceChip key={r} sourceRef={r} label={r} />)}</p>
        </div>
      ) : null}
      {dropped && shownDropped ? (
        <div data-testid="dropped-by" className="flex flex-col gap-1 border border-rule p-3">
          <p className="m-0 text-[13px] font-semibold">Dropped by this check</p>
          {dropper ? <p className="m-0 text-sm font-medium">{dropper.question}</p> : null}
          <p className="m-0 text-[13px]">{shownDropped.resultText}</p>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <h4 className="m-0 font-sans text-[13px] font-semibold normal-case">Rule these out first</h4>
        <CheckSteps leadId={leadId} steps={steps} onResult={(r) => r.lead && setLive(r.lead)} />
      </div>
      <CoverageList leadId={leadId} />
      <p className="m-0 text-xs text-mute">{LEAD_FOOTER}</p>
    </article>
  );
}
