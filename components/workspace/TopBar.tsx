"use client";
// The 64px bar over the workspace (mockup 01): wordmark, the one ask box, and who the screen is built for.
import Link from "next/link";
import { AskBox } from "@/components/controls/AskBox";
import { PersonSwitch } from "@/components/controls/PersonSwitch";
import type { Person } from "@/lib/openui/persons-core";

/** `codeOpen`/`onCode`: the "Show the code" drawer (Task 24b), which `codeFor` names. */
type TopBarProps = { initialQuestion?: string; onAsk: (question: string) => void; person: Person; onPerson: (p: Person) => void; codeOpen?: boolean; onCode?: () => void; codeFor?: string };

export function TopBar({ initialQuestion = "", onAsk, person, onPerson, codeOpen = false, onCode, codeFor }: TopBarProps) {
  return (
    <header className="flex h-16 shrink-0 items-center gap-5 border-b border-rule bg-panel px-6">
      <h1 className="m-0 shrink-0 text-[22px] leading-none font-normal">Second Source</h1>
      <AskBox key={initialQuestion} initial={initialQuestion} compact label="Ask a question, or enter a bill, name or company" placeholder="Try: Who lobbied on the NO FAKES Act (S. 1367)?" onSubmit={onAsk} />
      <div className="ml-auto flex shrink-0 items-center gap-4">
        {onCode ? (
          <button
            type="button"
            aria-expanded={codeOpen}
            aria-controls={codeOpen ? codeFor : undefined}
            onClick={onCode}
            className={`min-h-11 border-2 px-3 font-mono text-xs uppercase tracking-wider focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral ${codeOpen ? "border-coral text-bone" : "border-bone text-bone"}`}
          >
            Show the code
          </button>
        ) : null}
        <PersonSwitch variant="select" selected={person} onSelect={onPerson} />
        <Link href="/about" className="text-[13px] text-bone underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">About</Link>
      </div>
    </header>
  );
}
