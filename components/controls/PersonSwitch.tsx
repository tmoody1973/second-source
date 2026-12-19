"use client";
// Who the screen is built for: real radio inputs, or one labelled select. Only the people built so far are offered (Task 31).
import { useId } from "react";
import { PERSON_LABELS, SHOWN_PERSONS, type Person } from "@/lib/openui/persons-core";

type PersonSwitchProps = { selected: Person | undefined; onSelect: (p: Person) => void; variant?: "radios" | "select" };

/** The top bar's form (mockup 01): one labelled select. */
function PersonSelect({ selected, onSelect }: PersonSwitchProps) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 text-bone">
      <label htmlFor={id} className="text-[13px] text-mute">Viewing as</label>
      <select
        id={id}
        value={selected}
        onChange={(e) => onSelect(e.target.value as Person)}
        className="h-11 rounded-none border-2 border-bone bg-panel px-2.5 text-sm font-medium uppercase tracking-[0.06em] text-bone max-md:text-base"
      >
        {SHOWN_PERSONS.map((p) => (
          <option key={p} value={p}>{PERSON_LABELS[p]}</option>
        ))}
      </select>
    </div>
  );
}

export function PersonSwitch({ selected, onSelect, variant = "radios" }: PersonSwitchProps) {
  if (variant === "select") return <PersonSelect selected={selected} onSelect={onSelect} />;
  return (
    <fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0 text-bone">
      <legend className="mb-1 p-0 text-xs text-mute">Who the screen is built for</legend>
      {SHOWN_PERSONS.map((p) => (
        <label
          key={p}
          className="relative flex min-h-11 min-w-24 flex-1 cursor-pointer flex-col items-center justify-center border-2 border-bone bg-panel px-3 text-[13px] font-medium has-[:checked]:bg-bone has-[:checked]:text-on-light has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-coral"
        >
          <input type="radio" name="person" value={p} checked={selected === p} onChange={() => onSelect(p)} className="sr-only" />
          <span>{PERSON_LABELS[p]}</span>
        </label>
      ))}
    </fieldset>
  );
}
