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
      {/* A column in a narrow card, a row from the @xl container width up (T30a): six labels in six columns of a 480px panel collided. */}
      <ol aria-label="Where the bill is" className="flex flex-col @xl:grid" style={{ gridTemplateColumns: `repeat(${track.steps.length}, minmax(0, 1fr))` }}>
        {track.steps.map((s, i) => {
          const selected = i === open;
          const here = s.state === "here" || s.state === "failed";
          const label = stepLabel(s, track.kind, plain);
          const last = i === track.steps.length - 1;
          const into = i === 0 ? "hidden" : i <= hereIndex ? "bg-bone" : "bg-rule"; // the line coming into this step
          const out = last ? "hidden" : i < hereIndex ? "bg-bone" : "bg-rule"; // the line leaving it
          return (
            <li key={s.key} className="relative flex">
              <button
                type="button"
                aria-expanded={selected}
                aria-controls={`${id}-detail`}
                onClick={() => setOpen(i)}
                className="group flex min-h-11 w-full flex-row items-center gap-3 text-left @xl:flex-col @xl:gap-1.5 @xl:px-0.5 @xl:pb-1 @xl:text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
              >
                <span className={`order-3 h-4 font-mono text-[12px] leading-4 tracking-wider whitespace-nowrap uppercase text-coral @xl:order-none ${here ? "" : "hidden @xl:invisible @xl:block"}`} aria-hidden={!here}>
                  {here ? "You are here" : "·"}
                </span>
                <span className="relative order-1 flex w-4 shrink-0 items-center justify-center self-stretch @xl:order-none @xl:h-4 @xl:w-full @xl:self-auto">
                  <span aria-hidden="true" className={`absolute top-0 left-1/2 h-1/2 w-0.5 -translate-x-1/2 @xl:hidden ${into}`} />
                  <span aria-hidden="true" className={`absolute bottom-0 left-1/2 h-1/2 w-0.5 -translate-x-1/2 @xl:hidden ${out}`} />
                  <span aria-hidden="true" className={`absolute top-1/2 left-0 hidden h-0.5 w-1/2 -translate-y-1/2 @xl:block ${into}`} />
                  <span aria-hidden="true" className={`absolute top-1/2 right-0 hidden h-0.5 w-1/2 -translate-y-1/2 @xl:block ${out}`} />
                  <Marker s={s} />
                </span>
                <span className={`order-2 px-1 text-[13px] leading-tight @xl:order-none @xl:text-[12px] ${selected ? "bg-bone text-on-light" : reached(s) ? "text-bone" : "text-mute"} group-hover:underline`}>{label}</span>
                {s.date && reached(s) ? <span className="order-4 ml-auto font-mono text-[12px] text-mute @xl:order-none @xl:ml-0 @xl:hidden @2xl:block">{billDate(s.date, plain)}</span> : null}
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
