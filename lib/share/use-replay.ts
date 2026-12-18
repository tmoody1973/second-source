"use client";
// A shared link's workspace (shares wave): the saved copy drawn with the live workspace's own state, read-only. Picking a box
// shows the panel saved for it, if the link holds one. Nothing here sends a request: no model, no source, no tool (rule 7).
import { useCallback, useMemo, useState } from "react";
import type { Person } from "@/lib/openui/persons-core";
import type { InvestigationState } from "@/lib/workspace/investigation";
import { panelOf, replay, type Segment } from "./replay";

export type Replayed = InvestigationState & {
  ask: (question: string) => void;
  tap: (nodeId: string) => void;
  setPerson: (p: Person) => void;
  retry: (source: string) => void;
  /** A box the link holds no panel for, after it was picked; null otherwise. */
  notSaved: string | null;
};

const none = () => undefined;

/** `segments` null: not a shared link; the hook holds an empty state that nothing reads. */
export function useReplay(segments: readonly Segment[] | null): Replayed {
  const start = useMemo(() => replay(segments ?? []), [segments]);
  const [view, setView] = useState<{ state: InvestigationState; notSaved: string | null }>({ state: start, notSaved: null });
  const tap = useCallback(
    (nodeId: string) =>
      setView((v) => {
        const shown = panelOf(segments ?? [], v.state, nodeId);
        return shown ? { state: shown, notSaved: null } : { state: { ...v.state, selectedNodeId: nodeId }, notSaved: nodeId };
      }),
    [segments],
  );
  return { ...view.state, notSaved: view.notSaved, ask: none, tap, setPerson: none, retry: none };
}
