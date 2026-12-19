"use client";
// The phone's side panel (phone plan Task 2): a sheet over the bottom of the map with three snaps, as Apple Maps does it.
// Only the handle row drags (pointer events, captured once the finger has moved), so a drag on the map pans the map and a drag in
// the panel scrolls the panel. The handle is a real button: a press, Enter or Space cycles the snaps; Escape steps down. Nothing
// traps focus. At peek the body is clipped off the screen and inert, so Tab never lands on a control nobody can see.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import {
  DRAG_SLOP_PX, FLICK_STALE_MS, lowerSnap, MAP_KEEP_PX, nextSnap, settle, SHEET_PEEK_CSS, SNAP_EASE, SNAP_MS, snapHeights,
  type Snap, type SnapHeights,
} from "@/lib/workspace/sheet-snap";

type Props = {
  snap: Snap;
  onSnap: (snap: Snap) => void;
  /** The one line shown at peek: the selected box's name, or "Side panel". */
  peekLabel: string;
  /** A phone held sideways: peek and full only. */
  landscape?: boolean;
  /** Hears the snap heights in px whenever the area changes size (the map keeps the chosen box above the sheet with them). */
  onHeights?: (heights: SnapHeights) => void;
  /** The map's canvas area: half stops short of its top edge plus one box (MAP_KEEP_PX), however tall the chrome above it grows. */
  keepClear?: RefObject<HTMLElement | null>;
  children: ReactNode;
};

const NAME = "Side panel";
const NONE: SnapHeights = { peek: 0, half: 0, full: 0 };
type Gesture = { id: number; y0: number; y: number; t: number; v: number; moved: boolean };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function BottomSheet({ snap, onSnap, peekLabel, landscape = false, onHeights, keepClear, children }: Props) {
  const bodyId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLButtonElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const dragged = useRef(false); // a drag just ended: a pointer's click that may follow it is not a press
  const [heights, setHeights] = useState<SnapHeights>(NONE);
  const [dy, setDy] = useState<number | null>(null); // the finger's travel while dragging, down positive
  // The slide is switched on once real heights are in: until the first measure the sheet waits below the screen, and animating
  // that first move showed the sheet sliding down over the map as the page woke up (phone plan Task 6, fix round 1).
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (heights.full <= 0) return;
    // Two frames on: at least one has painted at the measured position, so the move to it is never animated.
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setArmed(true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [heights.full]);

  // Sideways at peek the body is inert, so a notice or status line that lands in it (Could not show..., lda.gov is limiting requests)
  // is neither shown nor heard. This line, outside the body, repeats that text for a screen reader; elsewhere it stays empty.
  const [said, setSaid] = useState("");
  useEffect(() => {
    const body = document.getElementById(bodyId);
    if (!landscape || snap !== "peek" || !body) return; // the last run's cleanup already emptied the line
    const read = () => setSaid([...body.querySelectorAll('[role="status"], [role="alert"]')].map((n) => n.textContent?.trim()).filter(Boolean).join(" "));
    read();
    const watch = new MutationObserver(read);
    watch.observe(body, { childList: true, subtree: true, characterData: true });
    return () => {
      watch.disconnect();
      setSaid("");
    };
  }, [landscape, snap, bodyId]);

  // The area's height, the peek strip (its CSS holds the safe area) and where the map's canvas starts, measured before paint and
  // again whenever either resizes (the map's status lines above the canvas grow as an answer streams in).
  useLayoutEffect(() => {
    const root = rootRef.current;
    const probe = probeRef.current;
    if (!root || !probe) return;
    const clear = keepClear?.current ?? null;
    const measure = () => {
      const top = root.offsetParent?.getBoundingClientRect().top ?? 0;
      const keep = clear ? clear.getBoundingClientRect().top - top + MAP_KEEP_PX : 0;
      const next = snapHeights(root.offsetHeight, probe.offsetHeight, keep);
      setHeights((h) => (h.peek === next.peek && h.half === next.half && h.full === next.full ? h : next));
    };
    measure();
    if (typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    if (clear) ro.observe(clear);
    return () => ro.disconnect();
  }, [keepClear]);
  useEffect(() => onHeights?.(heights), [heights, onHeights]);
  // However the sheet reaches peek (Escape, a drag, a new answer started from a button in the panel), its body goes inert: focus
  // inside it moves to the handle, never dropped to the page. Focus elsewhere is left alone.
  useLayoutEffect(() => {
    if (snap === "peek" && document.getElementById(bodyId)?.contains(document.activeElement)) handleRef.current?.focus();
  }, [snap, bodyId]);

  const visible = dy === null ? heights[snap] : clamp(heights[snap] - dy, heights.peek, heights.full);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented || snap === "peek") return;
    e.preventDefault(); // one Escape, one effect: listeners further out (a highlighted figure) leave it
    onSnap(lowerSnap(snap, landscape));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary) return; // a second finger never takes over the drag
    dragged.current = false;
    if (e.button !== 0) return;
    gesture.current = { id: e.pointerId, y0: e.clientY, y: e.clientY, t: e.timeStamp, v: 0, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const travel = e.clientY - g.y0;
    if (!g.moved && Math.abs(travel) < DRAG_SLOP_PX) return; // still a tap
    // Captured only once it is a drag: a tap keeps its click on the button. It throws if the pointer has already gone.
    if (!g.moved) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // the drag still works without capture while the finger stays on the row
      }
    }
    const dt = e.timeStamp - g.t;
    const v = dt > 0 ? 0.8 * ((e.clientY - g.y) / dt) + 0.2 * g.v : g.v;
    gesture.current = { ...g, y: e.clientY, t: e.timeStamp, v, moved: true };
    setDy(travel);
  };
  // Pointer cancel, or the row losing its capture (only the row's own: the event bubbles, and a touch begins captured to the button,
  // which hands it to the row as a drag starts), ends a drag where it began.
  const end = (e: PointerEvent<HTMLDivElement>, release: boolean) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    setDy(null);
    if (!g.moved) return;
    dragged.current = true;
    if (!release) return;
    const v = e.timeStamp - g.t > FLICK_STALE_MS ? 0 : g.v; // a pause before letting go is not a flick
    onSnap(settle(e.clientY - g.y0, v, snap, heights, landscape));
  };

  // A touch drag is followed by no click at all, so the flag can outlive it: Enter and Space (a click with detail 0) always count.
  const onPress = (e: MouseEvent<HTMLButtonElement>) => {
    const afterDrag = dragged.current;
    dragged.current = false;
    if (afterDrag && e.detail !== 0) return;
    onSnap(nextSnap(snap, landscape));
  };

  return (
    <div
      ref={rootRef}
      data-testid="bottom-sheet"
      data-snap={snap}
      onKeyDown={onKeyDown}
      className={`absolute inset-0 z-30 flex flex-col overflow-hidden border-t-2 border-bone bg-panel ${dy === null && armed ? "transition-transform motion-reduce:transition-none" : ""}`}
      // While a finger drags, the body keeps its full size (no reflow per frame); at rest it ends where the screen does.
      style={{ transform: heights.full > 0 ? `translateY(${heights.full - visible}px)` : "translateY(100%)", paddingBottom: dy === null ? heights.full - heights[snap] : 0, transitionDuration: `${SNAP_MS}ms`, transitionTimingFunction: SNAP_EASE }}
    >
      <div ref={probeRef} aria-hidden="true" className="pointer-events-none invisible absolute top-0 left-0 w-0" style={{ height: SHEET_PEEK_CSS }} />
      <div className="flex shrink-0 touch-none select-none" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={(e) => end(e, true)} onPointerCancel={(e) => end(e, false)} onLostPointerCapture={(e) => e.target === e.currentTarget && end(e, false)}>
        <button
          ref={handleRef}
          type="button"
          aria-expanded={snap !== "peek"}
          aria-controls={bodyId}
          onClick={onPress}
          className="flex h-14 w-full min-w-0 flex-col items-center justify-center gap-2 pr-[max(1.5rem,env(safe-area-inset-right))] pl-[max(1.5rem,env(safe-area-inset-left))] text-bone focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-coral"
        >
          <span aria-hidden="true" className="block h-1 w-10 shrink-0 bg-bone" />
          <span className="block max-w-full truncate text-sm font-semibold">
            {peekLabel === NAME ? null : <span className="sr-only">{NAME}: </span>}
            <span>{peekLabel}</span>
          </span>
        </button>
      </div>
      <p data-testid="sheet-live" aria-live="polite" className="sr-only">{said}</p>
      <div id={bodyId} inert={snap === "peek" && dy === null} className="overscroll-contain flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-rule pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
        {children}
      </div>
    </div>
  );
}
