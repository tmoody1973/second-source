// Always with the canvas (DESIGN.md), as mockup 01 draws it: a plain text row below the map. Meaning is carried by words.
// The lines carry no words (Task 24a, rule 7), so what their squares and the boxes' dollars mean is said here, once.
export function Legend() {
  return (
    <div role="group" aria-label="Legend" className="flex flex-wrap gap-x-5 gap-y-1 font-body text-[13px] text-mute">
      <span>Solid line: one filed record</span>
      <span>Dashed line: inferred, needs a check</span>
      <span>Square on a line: opens its filing</span>
      <span>Thicker line, firm to client only: more dollars reported. Thin: smaller or no amount reported.</span>
      <span>Coral outline: selected</span>
      <span>In-house: the organization files for itself</span>
      <span>Dollars on a box: only the filings drawn, whole filings, all issues</span>
    </div>
  );
}
