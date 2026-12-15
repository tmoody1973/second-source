"use client";
// Who the screen is built for. Five real radio inputs; the three not built stay visible, disabled, and say so in text.
import { isBuilt, PERSONS, PERSON_LABELS, type Person } from "@/lib/openui/persons-core";

export function PersonSwitch({ selected, onSelect }: { selected: Person | undefined; onSelect: (p: Person) => void }) {
  return (
    <fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0 text-bone">
      <legend className="mb-1 p-0 text-xs text-mute">Who the screen is built for</legend>
      {PERSONS.map((p) => {
        const built = isBuilt(p);
        return (
          <label
            key={p}
            className={`relative flex min-h-11 min-w-24 flex-1 flex-col items-center justify-center border-2 border-bone px-3 text-[13px] font-medium has-[:checked]:bg-bone has-[:checked]:text-on-light has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-coral ${built ? "cursor-pointer bg-panel" : "cursor-not-allowed bg-panel"}`}
          >
            <input type="radio" name="person" value={p} checked={selected === p} disabled={!built} onChange={() => onSelect(p)} className="sr-only" />
            <span>{PERSON_LABELS[p]}</span>
            {built ? null : <span className="text-[11px] font-normal text-mute">Not built yet</span>}
          </label>
        );
      })}
    </fieldset>
  );
}
