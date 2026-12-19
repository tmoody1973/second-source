"use client";
// Task 23: the side panel's Expand view. The same <aside> is restyled as a modal dialog, never remounted, so the box, the tab,
// the dials and anything a check or web search holds stay as they were. While open: Tab and Shift+Tab wrap inside it, Esc or a
// press outside closes it, the page behind is inert, and on close focus goes back to the button that opened it.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

const FOCUSABLE = "button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex='-1'])";

const focusables = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => !e.closest("[hidden],[inert]"));

/** `enabled`: there is a panel to expand. When it goes false (Go deeper, Try again, a repair) the dialog closes for good (review I3). */
export function useExpand(enabled = true): {
  expanded: boolean;
  toggle: () => void;
  dialogRef: RefObject<HTMLElement | null>;
  buttonRef: RefObject<HTMLButtonElement | null>;
  scrollRef: RefObject<HTMLDivElement | null>;
} {
  const [expanded, setExpanded] = useState(false);
  // Adjusted while rendering, not in an effect: the emptied panel never draws as a dialog, and its key trap is never kept.
  if (!enabled && expanded) setExpanded(false);
  const dialogRef = useRef<HTMLElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollTop = useRef<number | null>(null); // set only by an open or a close, so the first draw moves nothing

  const set = useCallback((open: boolean) => {
    scrollTop.current = scrollRef.current?.scrollTop ?? 0;
    setExpanded(open);
  }, []);
  const toggle = useCallback(() => set(!expanded), [expanded, set]);

  // The new size reflows the panel: put it back where the person was reading, and keep focus on the button.
  useLayoutEffect(() => {
    if (scrollTop.current === null) return;
    if (scrollRef.current) scrollRef.current.scrollTop = scrollTop.current;
    scrollTop.current = null;
    buttonRef.current?.focus();
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      const root = dialogRef.current;
      if (!root) return;
      if (e.key === "Escape") {
        e.preventDefault();
        set(false);
        return;
      }
      if (e.key !== "Tab") return;
      const all = focusables(root);
      const first = all[0];
      const last = all.at(-1);
      if (!first || !last) return;
      const at = document.activeElement;
      if (e.shiftKey && (at === first || !root.contains(at))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (at === last || !root.contains(at))) {
        e.preventDefault();
        first.focus();
      }
    };
    const onPress = (e: PointerEvent) => {
      if (dialogRef.current && e.target instanceof Node && !dialogRef.current.contains(e.target)) set(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPress);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPress);
    };
  }, [expanded, set]);

  return { expanded, toggle, dialogRef, buttonRef, scrollRef };
}
