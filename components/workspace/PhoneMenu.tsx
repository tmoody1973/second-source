"use client";
// The phone top bar's Menu (phone plan Task 3): one 44 px button, and under the bar a panel holding the controls the desktop bar
// shows in a row. Not modal: focus moves in when it opens and Tab carries on past it; Escape or a tap outside closes it and gives
// focus back to the button. The panel stays mounted while hidden, so a share link made in it is still there when it reopens.
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

const FOCUSABLE = "button:not([disabled]), a[href], select:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

/** `children` gets `close` for an item that hands the screen back once pressed (Show the code). */
/** `className`: the wrapper's place in the bar. Escape anywhere in it (the button too, after a Shift+Tab out of the panel) closes. */
export function PhoneMenu({ className, children }: { className?: string; children: (close: () => void) => ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Closing by Escape or by an item asks for focus back on the button; the effect gives it (a close passed down into render may
  // not touch a ref itself).
  const [refocus, setRefocus] = useState(0);
  const close = useCallback(() => {
    setOpen(false);
    setRefocus((n) => n + 1);
  }, []);
  useEffect(() => {
    if (refocus > 0) buttonRef.current?.focus();
  }, [refocus]);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    // A click, not a pointerdown: a drag on the map pans it without closing the menu, and by the time a click lands the browser has
    // already moved focus, so a tap on the ask box keeps it there; a tap on nothing in particular gives it to the Menu button.
    const onClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || buttonRef.current?.contains(t)) return;
      setOpen(false);
      const at = document.activeElement;
      if (at === null || at === document.body || panelRef.current?.contains(at)) buttonRef.current?.focus();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [open]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open || e.key !== "Escape" || e.defaultPrevented) return; // closed: the Escape is someone else's
    e.preventDefault(); // one Escape, one effect: a highlighted figure on the map stays lit
    close();
  };

  return (
    <div className={className} onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className={`min-h-11 min-w-11 border-2 px-3 font-mono text-xs uppercase tracking-wider text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral ${open ? "border-coral" : "border-bone"}`}
      >
        Menu
      </button>
      {/* Anchored to the bar (the header is the positioned box): the screen's width less 16 px a side, or the safe area if wider. */}
      <div
        ref={panelRef}
        id={id}
        hidden={!open}
        className="absolute top-full right-[max(1rem,env(safe-area-inset-right))] left-[max(1rem,env(safe-area-inset-left))] z-50 mt-2 flex max-h-[calc(100dvh-8rem-env(safe-area-inset-bottom))] flex-col items-start gap-4 overflow-y-auto overscroll-contain border-2 border-bone bg-panel p-4"
      >
        {children(close)}
      </div>
    </div>
  );
}
