"use client";
// The employer picker (Task 11, decision 066): for a company not set up, the spellings FEC's employer summary lists employees'
// gifts under, each with FEC's own count, for the person to tick. No board is built until they press Build; the board then
// counts gifts filed under exactly the ticked spellings. Spellings that are the typed name, or the same name with Inc, Corp, LLC
// and the like, start ticked; every other spelling starts unticked, because names never merge on a look-alike (rule 3).
import { useId, useState } from "react";
import type { StreamEvent } from "@/lib/stream/events";
import { listWords } from "@/lib/learn/words";

type Choice = Extract<StreamEvent, { type: "committee_employers" }>;
type Found = Extract<Choice["found"], { status: "found" }>;

const OUTLINE = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";
const SMALL = "m-0 text-[13px] leading-relaxed text-mute";
const PRIMARY = `min-h-11 rounded-none border-2 border-bone bg-bone px-4 text-sm font-semibold uppercase tracking-[0.06em] text-on-light disabled:bg-panel disabled:text-mute ${OUTLINE}`;
const SECONDARY = `min-h-11 rounded-none border-2 border-bone bg-panel px-4 text-sm font-semibold uppercase tracking-[0.06em] text-bone ${OUTLINE}`;
const NONE_TICKED = "Tick at least one spelling to build the board.";

/** FEC's count, or, when only part of the summary was read, the sum of the rows read (which can be lower than FEC's own). */
const gifts = (n: number, partial: boolean) => `${n.toLocaleString("en-US")} ${n === 1 ? "gift" : "gifts"} ${partial ? "in the rows read (FEC may list more)" : "on file (FEC's count)"}`;
const period = (cycle: number) => `${cycle - 1} to ${cycle}`;

function Spellings({ choice, found, onBuild, busy }: { choice: Choice; found: Found; onBuild: (s: string[]) => void; busy: boolean }) {
  const [ticked, setTicked] = useState(() => new Set(found.spellings.filter((s) => s.ticked).map((s) => s.spelling)));
  const whyId = useId();
  const countId = useId();
  const toggle = (spelling: string) => setTicked((t) => (t.has(spelling) ? new Set([...t].filter((x) => x !== spelling)) : new Set([...t, spelling])));
  const none = ticked.size === 0;
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (!none && !busy) onBuild(found.spellings.map((s) => s.spelling).filter((s) => ticked.has(s))); }}>
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="mb-2 p-0 font-display text-xl uppercase">Which employer spellings count as {choice.company}?</legend>
        <p className={SMALL}>
          Donors write their own employer, so FEC files the same company under different spellings. These are the spellings FEC&apos;s summary of {period(found.cycle)} gifts
          lists for {choice.company}, in alphabetical order. The typed name, or the same name with Inc, Corp, LLC and the like, starts ticked; other spellings start
          unticked, because a similar name can be a different employer.{" "}
          {found.partial ? "The counts are summed from the rows read, so they can be lower than FEC's own across every committee" : "The counts are FEC's own across every committee"}; the board lists only the filings it counts.
        </p>
        {found.partial ? <p className={SMALL}>Only the first {found.partial.read} of the {found.partial.of} rows in FEC&apos;s summary were read, so other spellings may exist.</p> : null}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {found.spellings.map((s, i) => (
            <li key={s.spelling}>
              <label className={`flex min-h-11 cursor-pointer items-center gap-3 border-2 border-rule px-3 py-2 has-[:checked]:border-bone has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-coral`}>
                {/* The spelling is the checkbox's name; FEC's count describes it, so a screen reader hears both, name first. */}
                <input type="checkbox" checked={ticked.has(s.spelling)} onChange={() => toggle(s.spelling)} aria-labelledby={`${countId}-${i}-n`} aria-describedby={`${countId}-${i}-c`} className="size-5 shrink-0 rounded-none accent-coral focus-visible:outline-none" />
                <span className="flex min-w-0 flex-col">
                  <span id={`${countId}-${i}-n`} className="font-mono text-sm font-bold break-words">{s.spelling}</span>
                  <span id={`${countId}-${i}-c`} className="text-[13px] text-mute">{gifts(s.giftCount, found.partial !== null)}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <p className={SMALL}>
        Lobbying records count only under the client name {choice.company} as typed, or the same name with Inc, Corp, LLC and the like. Clients with other similar
        names are not counted.
      </p>
      {none ? <p id={whyId} role="status" className="m-0 text-[13px] font-semibold text-bone">{NONE_TICKED}</p> : null}
      <div>
        <button type="submit" disabled={none || busy} aria-describedby={none ? whyId : undefined} className={PRIMARY}>Build the board</button>
      </div>
    </form>
  );
}

/** `onBuild`: the ticked spellings, in the list's order. `onRetry`: asks FEC again (a new press). `busy`: a build is running. */
export function EmployerPicker({ choice, onBuild, onRetry, busy = false }: { choice: Choice; onBuild: (spellings: string[]) => void; onRetry: () => void; busy?: boolean }) {
  const { found } = choice;
  return (
    <section aria-label="Employer spellings" className="flex flex-col gap-3 border-b border-rule px-6 py-5 text-bone">
      {choice.confirmed ? <p className="m-0 text-[13px] text-bone">The board below counts gifts filed under {listWords([...choice.confirmed])}, the spellings picked here.</p> : null}
      {found.status === "found" ? <Spellings key={JSON.stringify(choice.confirmed)} choice={choice} found={found} onBuild={onBuild} busy={busy} /> : null}
      {found.status === "none" ? (
        <p className="m-0 text-[15px]">
          No employer spellings were found for {choice.company}: FEC&apos;s summary of {period(found.cycle)} gifts lists no employer that starts with those words, so
          there is no board to build.
        </p>
      ) : null}
      {found.status === "could_not_check" ? (
        <>
          <p className="m-0 text-[15px]">Could not check: FEC did not answer, so the spellings {choice.company} is filed under are not known yet.</p>
          <div>
            <button type="button" onClick={onRetry} className={SECONDARY}>Try again</button>
          </div>
        </>
      ) : null}
    </section>
  );
}
