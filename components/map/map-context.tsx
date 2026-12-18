"use client";
// What the workspace (Task 19) hands the map: what to do when a node is chosen, and which node is chosen.
// A link's filing opens through the record lookup (lib/records/record-context.tsx), never from the ref itself.
import { createContext, useContext, type ReactNode } from "react";

export type MapContextValue = {
  onSelectNode: (nodeId: string) => void;
  selectedNodeId?: string | null;
  streaming?: boolean; // boxes are still arriving: the map refits once they stop (components/map/MapCanvas.tsx, Fit)
  /** Hears how many nodes the canvas draws (boxes, and nodes merged into them), so the header matches the screen; null once gone. */
  onShown?: (nodes: number | null) => void;
  /** A bill question's drawn ranked records, in rank order (the ranked notice): the organization column follows it, and the map
   *  is fitted whole on load (ruling 5, 2026-12-18). */
  rank?: readonly string[];
};

const MapContext = createContext<MapContextValue>({ onSelectNode: () => {} });

export function MapProvider({ value, children }: { value: MapContextValue; children: ReactNode }) {
  return <MapContext.Provider value={value}>{children}</MapContext.Provider>;
}

export const useMapContext = (): MapContextValue => useContext(MapContext);
