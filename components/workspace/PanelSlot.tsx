"use client";
// Where the side panel sits (phone plan Task 2). Desktop and the home page: the 400/480 px column, exactly as before. A phone after
// a question: the bottom sheet over the map. The panel inside is the same element either way.
import type { ReactNode, RefObject } from "react";
import type { Snap, SnapHeights } from "@/lib/workspace/sheet-snap";
import { BottomSheet } from "./BottomSheet";

type Props = {
  walking: boolean;
  expanded: boolean;
  isHome: boolean;
  /** Set on a phone after a question; absent, the desktop column. */
  sheet?: { snap: Snap; onSnap: (s: Snap) => void; peekLabel: string; landscape: boolean; onHeights: (h: SnapHeights) => void; keepClear: RefObject<HTMLElement | null> };
  children: ReactNode;
};

export function PanelSlot({ walking, expanded, isHome, sheet, children }: Props) {
  if (sheet) {
    return (
      <div inert={walking} className="contents">
        <BottomSheet {...sheet}>{children}</BottomSheet>
      </div>
    );
  }
  return (
    // The 480px column stays in the row while the panel is expanded over the page, so the map does not move.
    // 400px below 1280 wide, so a 1024 screen still gives the map most of the width (T30a); 480px from xl up (mockup 01).
    // Below md after a question the server's markup hides this column: a phone shows the bottom sheet once the page hydrates, and the
    // 400 px column beside the map left it 0 px wide in the moments before (phone plan Task 6, fix round 1). Home stacks it instead.
    <div inert={walking} className={`flex w-[400px] shrink-0 xl:w-[480px] ${isHome ? "max-md:w-full" : "max-md:hidden"}`}>
      {expanded ? <div data-testid="panel-backdrop" aria-hidden="true" className="fixed inset-0 z-30 bg-ground/85" /> : null}
      {children}
    </div>
  );
}
