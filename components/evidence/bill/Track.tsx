"use client";
// Where the bill is: one step per stage of the process, marked "you are here". The stage is the server's, worked out in code
// from Congress.gov's actions (lib/bill/track.ts). Every step is a button that opens its action text and date (when the bill
// reached it) and one sentence on what the step means and what has to happen next. Opens at the step the bill is on.
import { useId, useState } from "react";
import { billDate, hereLine, stepLabel, stepSentence } from "@/lib/bill/words";
import type { TrackProps, TrackStepProps } from "@/lib/openui/bill-schema";
import { usePlain } from "@/lib/plain/wording-context";
import { LABEL, NOTE } from "../style";

const reached = (s: TrackStepProps): boolean => s.state === "done" || s.state === "here" || s.state === "failed";

function Marker({ s }: { s: TrackStepProps }) {
  const base = "relative z-10 block size-4 flex-none";
  switch (s.state) {
    case "done":
      return <span className={`${base} bg-bone`} />;
    case "here":
      return <span className={`${base} bg-coral outline-2 outline-offset-2 outline-coral`} />;
    case "failed":
      return <span className={`${base} flex items-center justify-center border-2 border-coral bg-ground font-mono text-[12px] leading-none text-coral`}>×</span>;
    case "skipped":
      return <span className={`${base} border-2 border-dashed border-mute bg-panel`} />;
    case "ahead":
      return <span className={`${base} border-2 border-rule bg-panel`} />;
  }
}

function stateWords(s: TrackStepProps, plain: boolean): string {
  if (s.state === "ahead") return plain ? "not reached yet" : "not reached";
  if (s.state === "skipped") return plain ? "no such step in the record" : "not in the record";
  const d = s.date ? ` ${billDate(s.date, plain)}` : "";
  return s.state === "failed" ? `failed${d}` : `reached${d}`;
}

function Detail({ s, t, id }: { s: TrackStepProps; t: TrackProps; id: string }) {
  const plain = usePlain();
  const label = stepLabel(s, t.kind, plain);
  return (
    <div id={id} role="region" aria-labelledby={`${id}-h`} aria-live="polite" className="bill-step-in flex flex-col gap-2 border-l-2 border-bone pl-3">
      <p id={`${id}-h`} className="flex flex-wrap items-baseline gap-x-2 font-sans text-[15px] font-semibold">
        <span>{label}</span>
        {s.date ? <span className="font-mono text-xs font-normal text-mute">{billDate(s.date, plain)}</span> : null}
      </p>
      {s.action ? (
        <div className="flex flex-col gap-1">
          <blockquote className="text-[14px] leading-snug">“{s.action}”</blockquote>
          <p className={NOTE}>{plain ? "What Congress.gov's record says" : `Congress.gov action${s.date ? `, ${s.date}` : ""}`}</p>
        </div>
      ) : null}
      {s.latest ? (
        <p className="text-[13px]">
          <span className="font-mono text-xs text-mute">{plain ? `Latest action, ${billDate(s.latest.date, true)}: ` : `Latest action ${s.latest.date}: `}</span>“{s.latest.text}”
        </p>
      ) : null}
      <p className="text-[14px] leading-snug text-bone">{stepSentence(s, t, plain)}</p>
    </div>
  );
}

export function Track({ track }: { track: TrackProps }) {
  const plain = usePlain();
  const id = useId();
  const hereIndex = Math.max(0, track.steps.findIndex((s) => s.state === "here" || s.state === "failed"));
  const [open, setOpen] = useState(hereIndex);
  const at = track.steps[open] ?? track.steps[hereIndex];
  return (
    <div className="flex flex-col gap-3">
      <p className={LABEL}>{plain ? "Where it is" : "Status"}</p>
      <p className="font-display text-[17px] leading-tight uppercase">{hereLine(track, plain)}</p>
      <ol aria-label="Where the bill is" className="grid" style={{ gridTemplateColumns: `repeat(${track.steps.length}, minmax(0, 1fr))` }}>
        {track.steps.map((s, i) => {
          const selected = i === open;
          const here = s.state === "here" || s.state === "failed";
          const label = stepLabel(s, track.kind, plain);
          return (
            <li key={s.key} className="relative flex">
              <button
                type="button"
                aria-expanded={selected}
                aria-controls={`${id}-detail`}
                onClick={() => setOpen(i)}
                className="group flex min-h-11 w-full flex-col items-center gap-1.5 px-0.5 pb-1 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
              >
                <span className={`h-4 font-mono text-[12px] leading-4 tracking-wider whitespace-nowrap uppercase text-coral ${here ? "" : "invisible"}`} aria-hidden={!here}>
                  {here ? "You are here" : "·"}
                </span>
                <span className="relative flex h-4 w-full items-center justify-center">
                  <span aria-hidden="true" className={`absolute top-1/2 left-0 h-0.5 w-1/2 -translate-y-1/2 ${i === 0 ? "hidden" : i <= hereIndex ? "bg-bone" : "bg-rule"}`} />
                  <span aria-hidden="true" className={`absolute top-1/2 right-0 h-0.5 w-1/2 -translate-y-1/2 ${i === track.steps.length - 1 ? "hidden" : i < hereIndex ? "bg-bone" : "bg-rule"}`} />
                  <Marker s={s} />
                </span>
                <span className={`px-1 text-[12px] leading-tight ${selected ? "bg-bone text-on-light" : reached(s) ? "text-bone" : "text-mute"} group-hover:underline`}>{label}</span>
                {s.date && reached(s) ? <span className="hidden font-mono text-[12px] text-mute @2xl:block">{billDate(s.date, plain)}</span> : null}
                <span className="sr-only">, {stateWords(s, plain)}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {at ? <Detail key={at.key} s={at} t={track} id={`${id}-detail`} /> : null}
    </div>
  );
}
