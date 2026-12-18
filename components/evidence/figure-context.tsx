"use client";
// A figure in the panel and the map it came from (Task 30b, item 6): pressing a stat tile or a bar lights, on the map, only the
// lines whose own filing is one the figure is counted from, and the boxes they join. The workspace provides it; without it (a
// walkthrough screen, a test) a figure is plain text. `accessed`: the day its records are cited as read, YYYY-MM-DD;
// null means the day the citation is copied, read then and never while the page renders (it may be prerendered).
import { createContext, useContext, type ReactNode } from "react";
import type { RecordRef } from "@/lib/domain";
import { easternDay } from "@/lib/eastern-day";

/** `key`: which figure, so pressing it again clears it. `what`: the figure in words, for the map's status line. */
export type FigureFocus = { key: string; refs: readonly RecordRef[]; what: string };
export type FigureContextValue = { focus: FigureFocus | null; toggle?: (f: FigureFocus) => void; accessed: string | null };

const FigureContext = createContext<FigureContextValue | null>(null);

export function FigureProvider({ value, children }: { value: FigureContextValue; children: ReactNode }) {
  return <FigureContext.Provider value={value}>{children}</FigureContext.Provider>;
}

export const useFigureContext = (): FigureContextValue => useContext(FigureContext) ?? { focus: null, accessed: null };

/** The day a citation names: the saved copy's, else today in Washington at the moment it is copied. */
export const citedDay = (accessed: string | null): string => accessed ?? easternDay();
