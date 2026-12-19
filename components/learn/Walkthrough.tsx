"use client";
// Task 32: "New to this? Show me how lobbying works". Five screens, one idea each, from checked records: no model call and no
// network call; the only links go out to the government forms and the bill's Congress.gov page. The facts arrive as a
// LearnStory: the saved S. 1367 story (32a), any finished investigation's map (32b, opened over the map with onClose), or a
// bill picked from a topic (32c). A story with no lobbying form at all shows one screen that says so.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { LearnStory } from "@/lib/learn/types";
import { verdict } from "@/lib/learn/verdict";
import { StoryMap } from "./StoryMap";
import { BillCard, EmptyScreen, GuessScreen, HowMuchScreen, HowScreen, UnknownsScreen, WhoScreen } from "./screens";

export const STEPS = ["Guess", "Who", "How", "How much", "What we don't know"] as const;
const LAST = STEPS.length;

/** Side padding that clears a notch or a rounded corner when the phone is held sideways (env() is 0 everywhere else, so no pixel moves). */
const SIDE = "pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))]";
export const SIDE_WIDE = `${SIDE} lg:pl-[max(3rem,env(safe-area-inset-left))] lg:pr-[max(3rem,env(safe-area-inset-right))]`;
const TAP = "phone:inline-flex phone:min-h-11 phone:items-center";

const BUTTON = "min-h-11 rounded-none border-2 border-bone px-5 text-sm font-semibold uppercase tracking-[0.06em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";

/** Typing in a field, or a shortcut with a modifier, is not a request to change screens. */
const ignoreKey = (e: KeyboardEvent): boolean =>
  e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));

type Props = {
  story: LearnStory;
  /** Opened over a map: the header and the last screen go back to it instead of to the search page. */
  onClose?: () => void;
  /** The line under the name in the header. */
  title?: string;
  /** Drawn under the header, above the steps: the /learn page's topic box (32c). */
  top?: ReactNode;
  /** False while the topic box lists other bills (Task 30b, h): the steps of the story on screen would read as an answer. */
  steps?: boolean;
};

export function Walkthrough({ story, onClose, title = "How lobbying works, on one real bill", top, steps = true }: Props) {
  const [step, setStep] = useState(1);
  const [guess, setGuess] = useState<number | null>(null);
  // A new story (a bill picked on /learn) starts again at step 1, while `top`, the topic box, keeps its own state.
  const [shown, setShown] = useState(story);
  if (shown !== story) {
    setShown(story);
    setStep(1);
    setGuess(null);
  }
  const screen = useRef<HTMLElement>(null);
  const moved = useRef(false);
  const canNext = step < LAST && (step > 1 || guess !== null);
  const go = useCallback((to: number) => {
    moved.current = true;
    setStep(Math.min(LAST, Math.max(1, to)));
  }, []);

  useEffect(() => {
    if (moved.current) screen.current?.querySelector<HTMLElement>("h2")?.focus(); // the new screen is announced from its heading
  }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (ignoreKey(e)) return;
      if (e.key === "ArrowRight" && canNext) go(step + 1);
      if (e.key === "ArrowLeft" && step > 1) go(step - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, canNext, go]);

  const pick = (g: number) => {
    setGuess(g);
    go(2);
  };
  const restart = () => {
    setGuess(null);
    go(1);
  };

  const header = (
    <header className={`flex min-h-16 shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-rule bg-panel ${SIDE} py-3`}>
      {onClose ? (
        <span className="font-display text-[22px] leading-none uppercase text-bone">Second Source</span>
      ) : (
        <Link href="/" className={`${TAP} font-display text-[22px] leading-none uppercase text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral`}>Second Source</Link>
      )}
      <h1 className="m-0 font-mono text-xs font-bold tracking-[0.08em] text-mute">{title}</h1>
      {onClose ? (
        <button type="button" onClick={onClose} className="ml-auto min-h-11 text-[13px] text-bone underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">Back to the map</button>
      ) : (
        <Link href="/" className={`${TAP} ml-auto text-[13px] text-bone underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral`}>Back to search</Link>
      )}
    </header>
  );

  if (!steps) {
    return (
      <div className="flex min-h-dvh flex-col bg-ground text-bone">
        {header}
        {top}
      </div>
    );
  }

  if (story.empty) {
    return (
      <div className="flex min-h-dvh flex-col bg-ground text-bone">
        {header}
        {top}
        <main className={`flex flex-1 flex-col gap-5 py-8 lg:py-10 ${SIDE_WIDE}`}>
          <section aria-label="No records" className="flex max-w-[640px] flex-col gap-5">
            <EmptyScreen story={story} onClose={onClose} />
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-ground text-bone">
      {header}
      {top}

      <nav aria-label="Steps" className={`flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-rule py-3 ${SIDE_WIDE}`}>
        <ol className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 font-mono text-xs uppercase tracking-wider">
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i + 1 === step ? "step" : undefined} className={i + 1 === step ? "text-bone underline decoration-coral decoration-2 underline-offset-4" : "text-mute"}>
              {i + 1} {s}
            </li>
          ))}
        </ol>
        <p aria-live="polite" className="m-0 ml-auto font-mono text-xs uppercase tracking-wider text-mute">Step {step} of {LAST}</p>
      </nav>

      <main className={`grid flex-1 grid-cols-1 content-start gap-10 py-8 lg:grid-cols-[minmax(0,500px)_minmax(0,1fr)] lg:gap-12 lg:py-10 ${SIDE_WIDE}`}>
        <section key={step} ref={screen} aria-label={`Step ${step}: ${STEPS[step - 1]}`} className="learn-step-in flex min-w-0 flex-col gap-5">
          <p className="m-0 font-mono text-[13px] font-bold uppercase tracking-[0.08em] text-mute">{step} of {LAST} · {STEPS[step - 1]}</p>
          {step === 1 ? <GuessScreen story={story} onGuess={pick} /> : null}
          {step === 2 ? <WhoScreen story={story} verdict={verdict(story, guess)} /> : null}
          {step === 3 ? <HowScreen story={story} /> : null}
          {step === 4 ? <HowMuchScreen story={story} /> : null}
          {step === 5 ? <UnknownsScreen story={story} onRestart={restart} onClose={onClose} /> : null}
        </section>
        <div className="min-w-0">
          <StoryMap story={story} step={step} />
          {step === 1 ? <BillCard story={story} /> : null}
        </div>
      </main>

      {/* z-30: the story map's boxes (z-10) and tap targets (z-20) scroll under this bar on a phone, never over it. The bottom pad keeps
          the buttons above the home bar (env() is 0 on a desktop, so py-3 as before). */}
      <footer className={`sticky bottom-0 z-30 flex items-center gap-3 border-t border-rule bg-panel pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] ${SIDE_WIDE}`}>
        <button type="button" onClick={() => go(step - 1)} disabled={step === 1} className={`${BUTTON} bg-panel text-bone disabled:border-dim disabled:text-mute`}>
          Back
        </button>
        {step === 1 ? <p className="m-0 text-[13px] text-mute">Pick a guess to go on.</p> : null}
        <p className="m-0 ml-auto hidden font-mono text-xs text-mute lg:block">Arrow keys move between steps</p>
        {step > 1 && step < LAST ? (
          <button type="button" onClick={() => go(step + 1)} className={`${BUTTON} ml-auto bg-bone text-on-light lg:ml-0`}>
            Next
          </button>
        ) : null}
      </footer>
    </div>
  );
}
