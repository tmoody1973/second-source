// Always on the canvas (DESIGN.md). Meaning is carried by words as well as by line style.
const sample = "inline-block h-0 w-8 border-t-2 border-bone align-middle";

export function Legend() {
  return (
    <div role="group" aria-label="Legend" className="flex flex-col gap-1 border-2 border-bone bg-panel p-2 font-body text-xs text-bone">
      <span><span aria-hidden="true" className={`${sample} border-solid`} /> Solid line: one filed record</span>
      <span><span aria-hidden="true" className={`${sample} border-dashed`} /> Dashed line: inferred, needs a check</span>
      <span><span aria-hidden="true" className="inline-block h-3 w-5 border-2 border-coral align-middle" /> Coral outline: selected</span>
    </div>
  );
}
