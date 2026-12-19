"use client";
// When the phone's bottom sheet moves by itself (phone plan Task 2). The person's own drags and presses always win otherwise.
import { useCallback, useState } from "react";
import { LANDSCAPE_QUERY, PHONE_QUERY, type Snap, type SnapHeights } from "./sheet-snap";
import { useMediaQuery } from "./use-media-query";

type Inputs = {
  selectedNodeId: string | null;
  /** The first answer is still being drawn: the map is the thing to watch, so the sheet waits at peek. */
  drawing: boolean;
  /** Nothing is on the map: when an answer ends this way, the panel is where the reason is. */
  empty: boolean;
  /** A phone held sideways: no half snap (lib/workspace/sheet-snap.ts). */
  landscape: boolean;
};

/** The snap to show and how to set it. State adjusted while rendering, so a raise lands in the same commit as the selection. */
export function usePhoneSheet({ selectedNodeId, drawing, empty, landscape }: Inputs): [Snap, (s: Snap) => void] {
  const [snap, setSnap] = useState<Snap>("peek");
  const [seen, setSeen] = useState({ selectedNodeId, drawing });
  if (seen.selectedNodeId !== selectedNodeId || seen.drawing !== drawing) {
    setSeen({ selectedNodeId, drawing });
    if (drawing && !seen.drawing) setSnap("peek"); // a new answer: watch it draw
    else if (!drawing && seen.drawing && empty) setSnap(landscape ? "full" : "half");
    // A box tapped on the map: show its panel and leave the box in view above it. Sideways there is no room for both.
    else if (selectedNodeId !== null && selectedNodeId !== seen.selectedNodeId && !drawing && !landscape && snap === "peek") setSnap("half");
  }
  return [landscape && snap === "half" ? "peek" : snap, setSnap];
}

/**
 * The workspace's phone layout: on once a question is asked and the screen is a phone (PHONE_QUERY). The home page keeps its own
 * stacked layout. `cover`: how much of the map the settled sheet hides, in px (0 at full, where the map is not in view anyway).
 */
export function usePhoneLayout(inv: { selectedNodeId: string | null; map: string; work: { phase: string } | null }, isHome: boolean) {
  const phone = useMediaQuery(PHONE_QUERY) && !isHome;
  const landscape = useMediaQuery(LANDSCAPE_QUERY);
  const [snap, setSnap] = usePhoneSheet({ selectedNodeId: inv.selectedNodeId, drawing: inv.work?.phase === "running", empty: inv.map === "", landscape });
  const [heights, setHeights] = useState<SnapHeights | null>(null);
  const cover = phone && heights !== null && snap !== "full" ? heights[snap] : 0;
  /** Something the person asked for opened in the panel (Show the code): bring the sheet up if it is down. */
  const raise = useCallback(() => {
    if (snap === "peek") setSnap(landscape ? "full" : "half");
  }, [snap, landscape, setSnap]);
  return { phone, landscape, snap, setSnap, setHeights, cover, raise };
}
