"use client";
// The panel figure the map shows (Task 30b, item 6). It belongs to the panel it was pressed on: a new box, a new panel or the
// dials changing the figures clear it, with no effect. Pressing it again, Clear or Escape clears it.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FigureContextValue, FigureFocus } from "@/components/evidence/figure-context";

type Held = { f: FigureFocus; nodeId: string | null; panel: string };

export function useFigureFocus(nodeId: string | null, panel: string, accessed: string | null): FigureContextValue & { clear: () => void } {
  const [held, setHeld] = useState<Held | null>(null);
  const focus = held && held.nodeId === nodeId && held.panel === panel ? held.f : null;
  const toggle = useCallback(
    (f: FigureFocus) => setHeld((h) => (h && h.f.key === f.key && h.nodeId === nodeId && h.panel === panel ? null : { f, nodeId, panel })),
    [nodeId, panel],
  );
  const clear = useCallback(() => setHeld(null), []);
  useEffect(() => {
    if (!focus) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setHeld(null); // an Escape something nearer used (the phone sheet) is not this one
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [focus]);
  return useMemo(() => ({ focus, toggle, clear, accessed }), [focus, toggle, clear, accessed]);
}
