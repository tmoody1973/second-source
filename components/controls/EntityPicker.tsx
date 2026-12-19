"use client";
// Several records answer to one name: the person picks one (rule 3). Every candidate is shown as filed, with its own id.
// Nothing is merged, grouped or counted together.
import { SourceChip } from "@/components/evidence/SourceChip";
import type { EntityPickerProps } from "@/lib/openui/testing-schema";

type Props = EntityPickerProps & { selectedId: string | undefined; onSelect: (nodeId: string) => void };

export function EntityPicker({ name, candidates, selectedId, onSelect }: Props) {
  if (candidates.length === 0) return <p className="m-0 text-[13px] text-bone">No records found for {name}.</p>;
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0 text-bone">
      <legend className="mb-2 p-0 text-[13px] font-semibold">Which record do you mean by &ldquo;{name}&rdquo;?</legend>
      {candidates.map((c) => (
        <label key={c.nodeId} className={`flex min-h-11 cursor-pointer items-start gap-3 border px-3 py-[9px] ${selectedId === c.nodeId ? "border-2 border-coral" : "border-rule"}`}>
          <input type="radio" name={`entity-${name}`} value={c.nodeId} checked={selectedId === c.nodeId} onChange={() => onSelect(c.nodeId)} className="mt-1 size-4" />
          <span className="flex flex-col gap-1">
            <span className="text-sm font-medium">{c.label}</span>
            <span className="text-xs text-mute">{c.detail}</span>
            <SourceChip sourceRef={c.sourceRef} label={c.sourceRef} />
          </span>
        </label>
      ))}
    </fieldset>
  );
}
