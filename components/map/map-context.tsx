"use client";
// What the workspace (Task 19) hands the map: what to do when a node is chosen, and which node is chosen.
// A link's filing opens through the record lookup (lib/records/record-context.tsx), never from the ref itself.
import { createContext, useContext, type ReactNode } from "react";
import type { FigureFocus } from "@/components/evidence/figure-context";
import type { LinkView } from "@/lib/map/display";

export type MapContextValue = {
  onSelectNode: (nodeId: string) => void;
  selectedNodeId?: string | null;
  streaming?: boolean; // boxes are still arriving: the map refits once they stop (components/map/MapCanvas.tsx, Fit)
  /** Hears how many nodes the canvas draws (boxes, and nodes merged into them), so the header matches the screen; null once gone. */
  onShown?: (nodes: number | null) => void;
  /** A person's answers on similar-name lines (decision 039), by `from|to`, and how to give one; absent on a saved copy. */
  /** The panel figure whose filings the map shows (Task 30b, item 6), and how to clear it; absent when none is pressed. */
  figure?: FigureFocus | null;
  onClearFigure?: () => void;
  similar?: { decided: ReadonlyMap<string, "confirm" | "reject">; decide: (link: LinkView, decision: "confirm" | "reject" | "open") => Promise<void> };
  /** A phone's bottom sheet over the map (phone plan Task 2): `cover`, the px of the map's area it hides when settled. Absent on desktop. */
  sheet?: { cover: number };
};

const MapContext = createContext<MapContextValue>({ onSelectNode: () => {} });

export function MapProvider({ value, children }: { value: MapContextValue; children: ReactNode }) {
  return <MapContext.Provider value={value}>{children}</MapContext.Provider>;
}

export const useMapContext = (): MapContextValue => useContext(MapContext);
