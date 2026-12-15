"use client";
// The 64px bar over the workspace (mockup 01): wordmark, the one ask box, and who the screen is built for.
import { AskBox } from "@/components/controls/AskBox";
import { PersonSwitch } from "@/components/controls/PersonSwitch";
import type { Person } from "@/lib/openui/persons-core";

type TopBarProps = { onAsk: (question: string) => void; person: Person; onPerson: (p: Person) => void };

export function TopBar({ onAsk, person, onPerson }: TopBarProps) {
  return (
    <header className="flex h-16 shrink-0 items-center gap-5 border-b border-rule bg-panel px-6">
      <h1 className="m-0 shrink-0 text-[22px] leading-none font-normal">Second Source</h1>
      <AskBox compact label="Ask a question, or enter a bill, name or company" onSubmit={onAsk} />
      <div className="ml-auto shrink-0">
        <PersonSwitch variant="select" selected={person} onSelect={onPerson} />
      </div>
    </header>
  );
}
