"use client";
// Always with the canvas (DESIGN.md), as mockup 01 draws it: a plain text row below the map. Meaning is carried by words.
// The lines carry no words (Task 24a, rule 7), so what their squares and the boxes' dollars mean is said here, once.
// Everyone (Task 31) reads the same lines in plain words.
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
  "Dashed line between two organizations: similar name, not confirmed to be one organization",
  "Square on a line: opens its form",
  "Thicker line, firm to who hired them only: more dollars reported. Thin: smaller or no amount reported.",
  "Coral outline: selected",
  "In-house: the organization files its own lobbying forms",
  "Dollars on a box: only the forms drawn, for all their lobbying in those quarters",
];

export function Legend() {
  const lines = usePlain() ? PLAIN : OFFICIAL;
  return (
    <div role="group" aria-label="Legend" className="flex flex-wrap gap-x-5 gap-y-1 font-body text-[13px] text-mute">
      {lines.map((l) => <span key={l}>{l}</span>)}
    </div>
  );
}
