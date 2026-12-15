"use client";
// What the workspace (Task 19) hands the map: what to do when a node is chosen, and where a record opens.
import { createContext, useContext, type ReactNode } from "react";
import { recordUrl } from "@/lib/map/record-url";

export type MapContextValue = {
  onSelectNode: (nodeId: string) => void;
  recordUrl: (recordRef: string) => string | null;
};

const MapContext = createContext<MapContextValue>({ onSelectNode: () => {}, recordUrl });

export function MapProvider({ value, children }: { value: MapContextValue; children: ReactNode }) {
  return <MapContext.Provider value={value}>{children}</MapContext.Provider>;
}

export const useMapContext = (): MapContextValue => useContext(MapContext);
