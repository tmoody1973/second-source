"use client";
// Task 23 (decision 021, mockup 01): the panel's dials, a posting-date range and a minimum amount. They re-filter every tab's
// figures in code (lib/panel/dials.ts); they always say what they leave out, and Reset opens them all. Real labelled inputs.
// A bill's or a lobbyist's panel gets no amount dial: a filing's amount covers all its issues and is the firm's, not theirs.
import { useId } from "react";
import { formatUsd } from "@/components/evidence/style";
import { kindOfPrefix, parseNodeId } from "@/lib/domain";
import { applyDials, dialBounds, isOpen, OPEN_DIALS, type Dials, type LeftOut } from "@/lib/panel/dials";
import { usePlain } from "@/lib/plain/wording-context";
import type { PanelRows } from "@/lib/stream/events";

const LABEL = "font-mono text-xs uppercase tracking-[0.06em] text-mute";
const INPUT = "min-h-11 w-full border-2 border-bone bg-panel px-3 text-sm text-bone [color-scheme:dark] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";

const amountDial = (nodeId: string): boolean => {
  const kind = parseNodeId(nodeId)?.kind;
  return kind !== undefined && (kindOfPrefix(kind) === "organization" || kindOfPrefix(kind) === "lobbying_firm");
};

function leftOutText(out: LeftOut, d: Dials, plain: boolean): string {
  const parts = [
    out.noDate > 0 ? `${out.noDate} with no posting date` : null,
    out.before > 0 ? `${out.before} posted before ${d.from}` : null,
    out.after > 0 ? `${out.after} posted after ${d.to}` : null,
    out.noAmount > 0 ? `${out.noAmount} with no ${plain ? "dollar " : ""}amount` : null,
    out.below > 0 ? `${out.below} under ${formatUsd(d.minAmount)}` : null,
  ].filter((p) => p !== null);
  return parts.length > 0 ? ` Left out: ${parts.join("; ")}.` : "";
}

export function PanelDials({ data, dials, onChange }: { data: PanelRows; dials: Dials; onChange: (d: Dials) => void }) {
  const id = useId();
  const plain = usePlain();
  const bounds = dialBounds(data.rows);
  const { rows, out } = applyDials(data.rows, dials);
  const what = plain ? "forms" : "filings";
  const total = data.rows.length;
  const stops = [0, ...bounds.amounts];
  const at = Math.max(0, stops.findIndex((s) => s >= dials.minAmount));
  const amount = dials.minAmount > 0 ? formatUsd(dials.minAmount) : null;
  const amountText = plain ? (amount ? `Only amounts of at least ${amount}` : "Any amount") : `Minimum amount: ${amount ?? "none"}`;
  const date = (key: "from" | "to") => (e: { target: { value: string } }) => onChange({ ...dials, [key]: e.target.value === "" ? null : e.target.value });

  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-2 border-bone p-4">
      <legend className="px-1 font-mono text-xs font-bold uppercase tracking-[0.08em] text-bone">{plain ? "Narrow down these forms" : "Filter these filings"}</legend>
      <div className="grid grid-cols-2 gap-3">
        <label htmlFor={`${id}-from`} className="flex flex-col gap-1">
          <span className={LABEL}>Posted from</span>
          <input id={`${id}-from`} type="date" value={dials.from ?? bounds.from ?? ""} min={bounds.from ?? undefined} max={bounds.to ?? undefined} onChange={date("from")} className={INPUT} />
        </label>
        <label htmlFor={`${id}-to`} className="flex flex-col gap-1">
          <span className={LABEL}>Posted to</span>
          <input id={`${id}-to`} type="date" value={dials.to ?? bounds.to ?? ""} min={bounds.from ?? undefined} max={bounds.to ?? undefined} onChange={date("to")} className={INPUT} />
        </label>
      </div>
      {amountDial(data.nodeId) && bounds.amounts.length > 0 ? (
        <label htmlFor={`${id}-min`} className="flex flex-col gap-1">
          <span className="text-[13px] text-bone">{amountText}</span>
          <input
            id={`${id}-min`}
            type="range"
            min={0}
            max={stops.length - 1}
            step={1}
            value={at}
            aria-valuetext={amount ?? "none"}
            onChange={(e) => onChange({ ...dials, minAmount: stops[Number(e.target.value)] ?? 0 })}
            className="h-11 w-full cursor-pointer accent-coral focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
          />
        </label>
      ) : null}
      <div className="flex items-start justify-between gap-3">
        <p role="status" className="m-0 text-[13px] text-bone">
          {isOpen(dials) ? `Showing all ${total} ${what}.` : `Showing ${rows.length} of ${total} ${what}.${leftOutText(out, dials, plain)}`}
        </p>
        <button
          type="button"
          disabled={isOpen(dials)}
          onClick={() => onChange(OPEN_DIALS)}
          className="min-h-11 shrink-0 border-2 border-bone px-3 font-mono text-xs font-bold uppercase tracking-[0.06em] text-bone disabled:border-rule disabled:text-mute focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
        >
          {plain ? "Show everything" : "Reset"}
        </button>
      </div>
      {rows.length === 0 ? <p className="m-0 border border-rule p-3 text-sm font-semibold text-bone">{plain ? "No forms found for these dates and amounts." : "No records found for these dates and amounts."}</p> : null}
    </fieldset>
  );
}
