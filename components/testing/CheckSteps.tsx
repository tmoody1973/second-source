"use client";
// The ordinary explanations to rule out, one row each (mockups 02 and 09). A code step runs on a tap; a person step waits
// for the person's answer. Both call the run_check tool. A tool error shows on the step, with a retry, never as nothing.
import { useState } from "react";
import { CouldNotCheck } from "@/components/evidence/CouldNotCheck";
import { SourceChip } from "@/components/evidence/SourceChip";
import { RecordProvider, useRecordContext } from "@/lib/records/record-context";
import { runCheckResult, type CheckStepData, type CheckStepsProps, type RunCheckResult } from "@/lib/openui/testing-schema";
import { BTN, CHIP, ROW } from "./style";
import { useCallTool } from "./tool-context";

type Shown = Pick<CheckStepData, "state" | "resultText" | "evidenceRefs">;
type Answer = "rules_it_out" | "does_not_rule_it_out";
const ANSWERED = new Set<CheckStepData["state"]>(["rules_it_out", "does_not_rule_it_out"]);
const STATE_WORD: Record<CheckStepData["state"], string> = {
  not_run: "Not run", needs_you: "Needs you", could_not_check: "Could not check", rules_it_out: "Checked: rules it out", does_not_rule_it_out: "Checked: does not rule it out",
};

type Props = CheckStepsProps & { onResult?: (r: RunCheckResult) => void };

export function CheckSteps({ leadId, steps, onResult }: Props) {
  const callTool = useCallTool();
  const outer = useRecordContext();
  const [results, setResults] = useState<Readonly<Record<string, Shown>>>({});
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

  const toggle = (set: ReadonlySet<string>, id: string, on: boolean): ReadonlySet<string> => new Set(on ? [...set, id] : [...set].filter((x) => x !== id));

  async function run(step: CheckStepData, personAnswer?: Answer) {
    setBusy((b) => toggle(b, step.id, true));
    try {
      const parsed = runCheckResult.parse(await callTool("run_check", personAnswer ? { leadId, checkId: step.id, personAnswer } : { leadId, checkId: step.id }));
      setResults((r) => ({ ...r, [step.id]: parsed.outcome }));
      setFailed((f) => toggle(f, step.id, false));
      onResult?.(parsed);
    } catch {
      setFailed((f) => toggle(f, step.id, true));
    } finally {
      setBusy((b) => toggle(b, step.id, false));
    }
  }

  const shown = steps.map((s) => ({ ...s, ...results[s.id] }));
  const done = shown.filter((s) => ANSWERED.has(s.state)).length;

  return (
    <div className="flex flex-col gap-2">
      <p className="font-mono text-xs text-mute">{done} of {steps.length} checked</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {shown.map((s) => (
          <li key={s.id} data-check-id={s.id} className={ROW}>
            <div className="flex items-start justify-between gap-3">
              <span className="text-sm font-medium">{s.question}</span>
              {s.state !== "not_run" ? <span className={`${CHIP} whitespace-nowrap border-2 border-bone text-bone`}>{STATE_WORD[s.state]}</span> : null}
            </div>
            {s.resultText ? <p className="m-0 text-[13px] text-mute">{s.resultText}</p> : null}
            {s.evidenceRefs?.length ? (
              <p className="m-0 flex flex-wrap gap-x-3 gap-y-1">{s.evidenceRefs.map((r) => <SourceChip key={r} sourceRef={r} label={r} />)}</p>
            ) : null}
            {failed.has(s.id) ? (
              <RecordProvider value={{ ...outer, onRetry: () => void run(s) }}>
                <CouldNotCheck source={`the records for "${s.question}"`} />
              </RecordProvider>
            ) : null}
            {s.state === "not_run" && s.settledBy === "code" && !failed.has(s.id) ? (
              <button type="button" className={`${BTN} self-start`} disabled={busy.has(s.id)} onClick={() => void run(s)}>Run check</button>
            ) : null}
            {s.state === "needs_you" && !failed.has(s.id) ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={BTN} disabled={busy.has(s.id)} onClick={() => void run(s, "rules_it_out")}>Rules it out</button>
                <button type="button" className={BTN} disabled={busy.has(s.id)} onClick={() => void run(s, "does_not_rule_it_out")}>Does not rule it out</button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
