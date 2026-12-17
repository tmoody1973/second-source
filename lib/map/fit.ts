// How the map frames itself (components/map/MapCanvas.tsx, Fit). Task 19 fix round 2, I1.
import { getViewportForBounds, type Rect, type Viewport } from "@xyflow/react";

/**
 * The lowest zoom at which the map stays readable. Its smallest text is 12px (a box's kind line, a link label) and a link's tap
 * target is 44px, the DESIGN.md floors, so both hold only at zoom 1 or more. At 0.85 they would be about 10px and 37px.
 */
export const READABLE_ZOOM = 1;
export const MAX_ZOOM = 2;

/** Room kept clear around a fit. The status line sits above the canvas (Workspace), so the top needs no more than the sides. */
export const FIT_PAD = { top: 24, right: 24, bottom: 24, left: 24 } as const;
export const FIT_PADDING = { top: `${FIT_PAD.top}px`, right: `${FIT_PAD.right}px`, bottom: `${FIT_PAD.bottom}px`, left: `${FIT_PAD.left}px` } as const;

/** The zoom that fits these bounds in a width × height canvas, unclamped below (so a caller can see it is too small). */
export const zoomToFit = (bounds: Rect, width: number, height: number): number =>
  getViewportForBounds(bounds, width, height, 0, MAX_ZOOM, FIT_PADDING).zoom;

/**
 * Where a first answer is held while it streams onto a fresh canvas (Task 24b): reading zoom, the layout's top-left corner (the
 * first column starts at x 0, the first row at y 0) in the padded corner. Boxes then appear where, and at the size, they will
 * stay; without it the canvas framed its first two boxes at twice the size and the rest arrived off screen.
 */
export const streamStartView = (): Viewport => ({ x: FIT_PAD.left, y: FIT_PAD.top, zoom: READABLE_ZOOM });

// Shift a centred offset just enough that [start, start + size] sits inside [lo, hi] on screen.
function keep(offset: number, start: number, size: number, zoom: number, lo: number, hi: number): number {
  const first = start * zoom + offset;
  const last = (start + size) * zoom + offset;
  if (first < lo) return offset + (lo - first);
  if (last > hi) return offset - (last - hi);
  return offset;
}

/**
 * The view of a tapped box and its new branch: centred at READABLE_ZOOM, then moved just enough to keep the tapped
 * box inside the padded canvas. When the branch is too tall for the floor, its far end is a pan away.
 */
export function branchView(branch: Rect, tapped: Rect | null, width: number, height: number): Viewport {
  // At reading zoom exactly (T30a): a small branch framed larger made the boxes jump in size and hid the rest of the map.
  const centred = getViewportForBounds(branch, width, height, READABLE_ZOOM, READABLE_ZOOM, FIT_PADDING);
  const { zoom } = centred;
  // T30a: with no tapped box (a first answer), keep the layout's top-left corner, where the subject sits, inside the canvas.
  if (tapped === null) return { zoom, x: Math.max(centred.x, FIT_PAD.left - branch.x * zoom), y: Math.max(centred.y, FIT_PAD.top - branch.y * zoom) };
  return {
    zoom,
    x: keep(centred.x, tapped.x, tapped.width, zoom, FIT_PAD.left, width - FIT_PAD.right),
    y: keep(centred.y, tapped.y, tapped.height, zoom, FIT_PAD.top, height - FIT_PAD.bottom),
  };
}
