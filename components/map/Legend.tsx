"use client";
// Always with the canvas (DESIGN.md), as mockup 01 draws it: a plain text row below the map. Meaning is carried by words.
// The lines carry no words (Task 24a, rule 7), so what their squares and the boxes' dollars mean is said here, once.
// Everyone (Task 31) reads the same lines in plain words.
// Below 1280 wide the whole list took about 190px of the map (Task 30b, f): solid and dashed stay in words, the rest folds.
import { useState, useSyncExternalStore } from "react";
import { usePlain } from "@/lib/plain/wording-context";

const OFFICIAL = [
  "Solid line: one filed record",
  "Dashed line: inferred, needs a check",
  "Dashed line between two clients: similar name, not confirmed to be one organization",
  "Square on a line: opens its filing",
  "Thicker line, firm to client only: more dollars reported. Thin: smaller or no amount reported.",
  "Coral outline: selected",
  "In-house: the organization files for itself",
  "Dollars on a box: only the filings drawn, whole filings, all issues",
];

const PLAIN = [
  "Solid line: one government form backs it",
  "Dashed line: a guess, not yet checked",
  "Dashed line between two boxes with similar names: not confirmed to be one company",
  "Square on a line: opens its form",
  "Thicker line, firm to who hired them only: more dollars reported. Thin: smaller or no amount reported.",
  "Coral outline: selected",
  "In-house: the organization files its own lobbying forms",
  "Dollars on a box: only the forms drawn, for all their lobbying in those quarters",
];

const WIDE = "(min-width: 1280px)"; // the width the panel grows to 480px (Task 30a)
const subscribe = (on: () => void) => {
  const m = typeof window.matchMedia === "function" ? window.matchMedia(WIDE) : null;
  m?.addEventListener("change", on);
  return () => m?.removeEventListener("change", on);
};
const isWide = () => (typeof window.matchMedia === "function" ? window.matchMedia(WIDE).matches : true);

export function Legend() {
  const lines = usePlain() ? PLAIN : OFFICIAL;
  const wide = useSyncExternalStore(subscribe, isWide, () => true);
  const [chosen, setChosen] = useState<boolean | null>(null); // the person's own open or close wins over the width
  const [solid, dashed, ...rest] = lines;
  const open = chosen ?? wide;
  return (
    <div role="group" aria-label="Legend" className="flex flex-wrap items-baseline gap-x-5 gap-y-1 font-body text-[13px] text-mute">
      <span>{solid}</span>
      <span>{dashed}</span>
      <details open={open} onToggle={(e) => setChosen(e.currentTarget.open)} className="[&[open]]:basis-full">
        <summary className={`${open && wide ? "hidden" : "inline-flex"} min-h-11 cursor-pointer items-center font-mono text-xs uppercase tracking-wider text-bone underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral`}>
          {open ? "Less of the key" : `More of the key (${rest.length})`}
        </summary>
        {rest.map((l) => <span key={l} className="mr-5 inline-block">{l}</span>)}
      </details>
    </div>
  );
}
