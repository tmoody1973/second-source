// The phone bottom sheet's snap rules (phone plan Task 2), pure so they are tested without a browser.
// Heights are the sheet's visible height in px, measured up from the bottom of the area under the top bar.
import { FIT_PAD } from "@/lib/map/fit";
import { BOX_H } from "@/lib/map/layout";

export type Snap = "peek" | "half" | "full";
export type SnapHeights = Record<Snap, number>;

const ORDER: readonly Snap[] = ["peek", "half", "full"];
const LANDSCAPE: readonly Snap[] = ["peek", "full"];

/** The handle row: a 44 px target plus the grab bar, and the one line (the box's name). In rem, like the handle's h-14, so larger text moves both. */
export const HANDLE_REM = 3.5;
/** What shows at peek: the handle row plus the home-bar safe area under it. CSS, so the safe area comes from the browser. */
export const SHEET_PEEK_CSS = `calc(${HANDLE_REM}rem + env(safe-area-inset-bottom))`;
/** Half: half the area under the top bar, unless that would cover the map's last useful strip (MAP_KEEP_PX). */
export const HALF_FRACTION = 0.5;
/** What half always leaves of the map: one box and the fit padding above and below it. */
export const MAP_KEEP_PX = BOX_H + FIT_PAD.top + FIT_PAD.bottom;
/** A release faster than this (px per ms, about 500 px a second) is a flick: one step further in its direction. */
export const FLICK_PX_PER_MS = 0.5;
/** A finger has to move this far (px) before the handle starts a drag; less is a tap, which cycles the snaps. */
export const DRAG_SLOP_PX = 4;
/** A pause this long (ms) before letting go means no flick, however fast the drag was earlier. */
export const FLICK_STALE_MS = 100;
/** Snap motion: the curve and length iOS sheets are commonly matched with. Off under prefers-reduced-motion. */
export const SNAP_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
export const SNAP_MS = 280;
/** A phone held sideways: too short for a useful half. Also the height below which a touch screen gets the sheet. */
export const SHORT_QUERY = "(max-height: 500px)";
/** A phone held sideways: short AND touch, so a laptop window zoomed to 200% (also short) is not taken for one. */
export const LANDSCAPE_QUERY = `${SHORT_QUERY} and (pointer: coarse)`;
/** The phone layout: under 48rem wide (Tailwind's md, in rem so it moves with the browser's font size exactly as max-md does), or a short touch screen (a phone held sideways). */
export const PHONE_QUERY = `(width < 48rem), ${LANDSCAPE_QUERY}`;

const snapsFor = (landscape: boolean) => (landscape ? LANDSCAPE : ORDER);

/** The handle button: peek, half, full, peek (no half on a landscape phone). */
export function nextSnap(current: Snap, landscape: boolean): Snap {
  const snaps = snapsFor(landscape);
  const i = snaps.indexOf(current);
  if (i === -1) return "full"; // half on a landscape phone
  return snaps[(i + 1) % snaps.length]!;
}

/** Escape: one step down, never below peek. */
export function lowerSnap(current: Snap, landscape: boolean): Snap {
  const snaps = snapsFor(landscape);
  const i = snaps.indexOf(current);
  return i <= 0 ? "peek" : snaps[i - 1]!;
}

/**
 * `area`: the height under the top bar; `peek`: the measured peek strip (SHEET_PEEK_CSS in px); `keep`: px from the top of the area
 * that half must leave uncovered (where the map's canvas starts, plus MAP_KEEP_PX), so a tapped box still has room above the sheet.
 */
export function snapHeights(area: number, peek: number, keep = 0): SnapHeights {
  return { peek, half: Math.max(peek, Math.min(Math.round(area * HALF_FRACTION), area - keep)), full: Math.max(peek, area) };
}

/**
 * Where a released drag lands. `dy`: how far the finger moved, down positive; `velocity`: px per ms, down positive.
 * The nearest snap to where the sheet ends up, then a flick moves one more step its way, never past either end.
 */
export function settle(dy: number, velocity: number, from: Snap, heights: SnapHeights, landscape = false): Snap {
  const snaps = snapsFor(landscape);
  const visible = heights[from] - dy;
  const nearest = snaps.reduce((best, s) => (Math.abs(heights[s] - visible) < Math.abs(heights[best] - visible) ? s : best), snaps[0]!);
  if (Math.abs(velocity) <= FLICK_PX_PER_MS) return nearest;
  const i = snaps.indexOf(nearest) + (velocity < 0 ? 1 : -1);
  return snaps[Math.min(snaps.length - 1, Math.max(0, i))]!;
}
