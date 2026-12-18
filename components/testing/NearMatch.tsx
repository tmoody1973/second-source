"use client";
// Two records that may be the same person or company (mockups 03 and 09). Never merged on a name alone:
// every strength still needs a person's tap (decision 016, option A). Decisions go through resolve_near_match.
import { useState } from "react";
import { SourceChip } from "@/components/evidence/SourceChip";
import type { NearMatchProps } from "@/lib/openui/testing-schema";
import { BTN } from "./style";
import { useCallTool } from "./tool-context";

const STRENGTH = { both_filings_agree: "Both filings agree", one_filing: "One filing", name_only: "Name search only" } as const;
const DECISIONS = [
  { decision: "confirm", button: "Confirm", saved: "confirmed as the same" },
  { decision: "reject", button: "Reject", saved: "kept separate" },
  { decision: "open", button: "Leave open", saved: "left open" },
] as const;

export function NearMatch({ investigationId, a, b, sharedFields, differingFields, evidence, evidenceRefs }: NearMatchProps) {
  const callTool = useCallTool();
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(d: (typeof DECISIONS)[number]) {
    setError(null);
    try {
      await callTool("resolve_near_match", { investigationId, a: a.nodeId, b: b.nodeId, decision: d.decision, evidenceRefs: evidenceRefs ?? [] });
      setSaved(d.saved);
    } catch (e) {
      // The server's message is already a plain sentence (lib/tools/handler.ts); it is shown as is, never behind a prefix.
      setError(e instanceof Error && e.message.trim() !== "" ? e.message : "Your answer could not be saved. Try again.");
    }
  }

  return (
    <section aria-label="Possible same record" className="flex flex-col gap-2 text-bone">
      {[a, b].map((s) => (
        <p key={s.nodeId} data-node-id={s.nodeId} className="m-0 text-[13px] leading-[19px]"><b>{s.label}</b>{s.detail ? `, ${s.detail}` : ""}</p>
      ))}
      <p className="m-0 text-xs text-mute">No shared ID. Evidence: <span className="font-semibold text-bone">{STRENGTH[evidence]}</span></p>
      {sharedFields.length > 0 ? <p className="m-0 text-xs text-mute">Shared: {sharedFields.map((f) => <span key={f} className="mr-2 text-bone">{f}</span>)}</p> : null}
      {differingFields.length > 0 ? <p className="m-0 text-xs text-mute">Differs: {differingFields.map((f) => <span key={f} className="mr-2 text-bone">{f}</span>)}</p> : null}
      {evidenceRefs?.length ? (
        <p className="m-0 flex flex-wrap gap-x-3 gap-y-1 text-xs"><span className="text-mute">Filings behind this:</span>{evidenceRefs.map((r) => <SourceChip key={r} sourceRef={r} label={r} />)}</p>
      ) : null}
      {saved ? (
        <p role="status" className="m-0 text-[13px] font-semibold">Your answer is saved: {saved}.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {DECISIONS.map((d) => <button key={d.decision} type="button" className={BTN} onClick={() => void decide(d)}>{d.button}</button>)}
        </div>
      )}
      {error ? <p role="alert" className="m-0 text-[13px] font-semibold">{error}</p> : null}
    </section>
  );
}
