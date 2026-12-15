// Always with the canvas (DESIGN.md), as mockup 01 draws it: a plain text row below the map. Meaning is carried by words.
export function Legend() {
  return (
    <div role="group" aria-label="Legend" className="flex flex-wrap gap-x-5 gap-y-1 font-body text-[13px] text-mute">
      <span>Solid line: one filed record</span>
      <span>Dashed line: inferred, needs a check</span>
      <span>Coral outline: selected</span>
    </div>
  );
}
