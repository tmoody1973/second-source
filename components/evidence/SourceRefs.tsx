"use client";
// The records behind a computed figure: one source chip, or a count that opens to the list of every filing it is made from.
import type { RecordRef } from "@/lib/domain";
import { SourceChip } from "./SourceChip";

export function SourceRefs({ refs, what = "filing" }: { refs: readonly RecordRef[]; what?: string }) {
  const [only] = refs;
  if (refs.length === 1 && only) return <SourceChip sourceRef={only} label={only} />;
  return (
    <details className="text-xs">
      <summary className="cursor-pointer font-mono text-coral underline underline-offset-2">
        {refs.length} {what}s
      </summary>
      <ul className="mt-1 flex flex-col gap-1">
        {refs.map((r) => <li key={r}><SourceChip sourceRef={r} label={r} /></li>)}
      </ul>
    </details>
  );
}
