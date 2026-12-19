// @vitest-environment jsdom
// Phone plan Task 2: the bottom sheet (components/workspace/BottomSheet.tsx), when it raises itself
// (lib/workspace/use-phone-sheet.ts) and the breakpoint hook (lib/workspace/use-media-query.ts).
// Drag gestures, Enter and Space on the real button, and the snap motion are checked in a browser (tests/e2e/phone-map.spec.ts).
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BottomSheet } from "@/components/workspace/BottomSheet";
import type { Snap } from "@/lib/workspace/sheet-snap";
import { useMediaQuery } from "@/lib/workspace/use-media-query";
import { usePhoneSheet } from "@/lib/workspace/use-phone-sheet";

afterEach(cleanup);

function sheet(snap: Snap, props: { landscape?: boolean; peekLabel?: string } = {}) {
  const onSnap = vi.fn();
  const view = render(
    <BottomSheet snap={snap} onSnap={onSnap} peekLabel={props.peekLabel ?? "Side panel"} landscape={props.landscape}>
      <button type="button">Inside the panel</button>
    </BottomSheet>,
  );
  const handle = screen.getByRole("button", { name: /^Side panel/ });
  const body = document.getElementById(handle.getAttribute("aria-controls") ?? "")!;
  return { onSnap, handle, body, view };
}

describe("BottomSheet", () => {
  it("has a real button handle that says whether the sheet is open and which body it controls", () => {
    const { handle, body } = sheet("peek");
    expect(handle.tagName).toBe("BUTTON");
    expect(handle.getAttribute("type")).toBe("button"); // a native button: Enter and Space press it
    expect(handle.getAttribute("aria-expanded")).toBe("false");
    expect(body).not.toBeNull();
    expect(body.contains(screen.getByText("Inside the panel"))).toBe(true);
    cleanup();
    expect(sheet("half").handle.getAttribute("aria-expanded")).toBe("true");
    cleanup();
    expect(sheet("full").handle.getAttribute("aria-expanded")).toBe("true");
  });

  it("names the handle Side panel, with the selected box's name when there is one, shown as its one line", () => {
    expect(sheet("peek").handle.textContent).toBe("Side panel");
    cleanup();
    const { handle } = sheet("peek", { peekLabel: "First box" });
    expect(handle.textContent).toBe("Side panel: First box");
    expect(screen.getByText("First box")).toBeTruthy();
  });

  it("a press cycles peek, half, full, and skips half on a landscape phone", () => {
    let s = sheet("peek");
    fireEvent.click(s.handle);
    expect(s.onSnap).toHaveBeenLastCalledWith("half");
    cleanup();
    s = sheet("half");
    fireEvent.click(s.handle);
    expect(s.onSnap).toHaveBeenLastCalledWith("full");
    cleanup();
    s = sheet("full");
    fireEvent.click(s.handle);
    expect(s.onSnap).toHaveBeenLastCalledWith("peek");
    cleanup();
    s = sheet("peek", { landscape: true });
    fireEvent.click(s.handle);
    expect(s.onSnap).toHaveBeenLastCalledWith("full");
  });

  it("a drag is not also a press, but the keyboard still works after one (a touch drag is followed by no click)", () => {
    const s = sheet("peek");
    const row = s.handle.parentElement!;
    fireEvent.pointerDown(row, { pointerId: 1, button: 0, clientY: 800 });
    fireEvent.pointerMove(row, { pointerId: 1, clientY: 700 });
    fireEvent.pointerUp(row, { pointerId: 1, clientY: 700 });
    expect(s.onSnap).toHaveBeenCalledTimes(1); // the release settled it
    fireEvent.click(s.handle, { detail: 1 }); // a mouse's click after its drag
    expect(s.onSnap).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(row, { pointerId: 2, button: 0, clientY: 800 });
    fireEvent.pointerUp(row, { pointerId: 2, clientY: 800 });
    fireEvent.pointerMove(row, { pointerId: 3, clientY: 700 }); // a stray move with no press: nothing
    expect(s.onSnap).toHaveBeenCalledTimes(1);
    cleanup();
    const t = sheet("peek");
    const trow = t.handle.parentElement!;
    fireEvent.pointerDown(trow, { pointerId: 4, button: 0, clientY: 800 });
    fireEvent.pointerMove(trow, { pointerId: 4, clientY: 700 });
    fireEvent.pointerUp(trow, { pointerId: 4, clientY: 700 });
    fireEvent.click(t.handle, { detail: 0 }); // Enter or Space: a click with detail 0
    expect(t.onSnap).toHaveBeenLastCalledWith("half");
    expect(t.onSnap).toHaveBeenCalledTimes(2);
  });

  it("Escape steps down from full to half and from half to peek; at peek it is left alone", () => {
    let s = sheet("full");
    fireEvent.keyDown(screen.getByText("Inside the panel"), { key: "Escape" });
    expect(s.onSnap).toHaveBeenLastCalledWith("half");
    cleanup();
    s = sheet("half");
    fireEvent.keyDown(s.handle, { key: "Escape" });
    expect(s.onSnap).toHaveBeenLastCalledWith("peek");
    cleanup();
    s = sheet("peek");
    const esc = fireEvent.keyDown(s.handle, { key: "Escape" });
    expect(esc).toBe(true); // not prevented: whatever else listens for Escape still hears it
    expect(s.onSnap).not.toHaveBeenCalled();
    cleanup();
    s = sheet("full", { landscape: true });
    fireEvent.keyDown(s.handle, { key: "Escape" });
    expect(s.onSnap).toHaveBeenLastCalledWith("peek");
  });

  it("leaves an Escape something inside already handled", () => {
    const s = sheet("full");
    const inner = screen.getByText("Inside the panel");
    inner.addEventListener("keydown", (e) => e.preventDefault());
    fireEvent.keyDown(inner, { key: "Escape" });
    expect(s.onSnap).not.toHaveBeenCalled();
  });

  it("moves focus to the handle when Escape lowers it to peek from inside the body", () => {
    const s = sheet("half");
    const inner = screen.getByText("Inside the panel");
    inner.focus();
    fireEvent.keyDown(inner, { key: "Escape" });
    expect(document.activeElement).toBe(s.handle);
  });

  it("at peek the clipped body is inert, so Tab never lands on a control off the screen; open, it is not", () => {
    expect(sheet("peek").body.hasAttribute("inert")).toBe(true);
    cleanup();
    expect(sheet("half").body.hasAttribute("inert")).toBe(false);
    cleanup();
    expect(sheet("full").body.hasAttribute("inert")).toBe(false);
  });

  it("only the handle row takes the touch gesture; the body scrolls on its own and does not chain into the page", () => {
    const { handle, body, view } = sheet("half");
    const row = handle.parentElement!;
    expect(row.className).toContain("touch-none");
    expect(body.className).not.toContain("touch-none");
    expect(view.container.firstElementChild!.className).not.toContain("touch-none");
    expect(body.className).toContain("overflow-y-auto");
    expect(body.className).toContain("overscroll-contain"); // Task 1's .scroll-contain stops at 767 px; a sideways phone is wider
  });

  it("snaps with a transition that reduced motion turns off", () => {
    const root = sheet("peek").view.container.firstElementChild as HTMLElement;
    expect(root.className).toContain("transition-transform");
    expect(root.className).toContain("motion-reduce:transition-none");
    expect(root.dataset.snap).toBe("peek");
  });
});

describe("usePhoneSheet", () => {
  type P = { selectedNodeId: string | null; drawing: boolean; empty: boolean; landscape: boolean };
  const start: P = { selectedNodeId: null, drawing: false, empty: false, landscape: false };
  const hook = (p: P = start) => renderHook((q: P) => usePhoneSheet(q), { initialProps: p });

  it("starts at peek and rises to half when a box is chosen", () => {
    const { result, rerender } = hook();
    expect(result.current[0]).toBe("peek");
    rerender({ ...start, selectedNodeId: "client:1" });
    expect(result.current[0]).toBe("half");
  });

  it("does not rise while the first answer is still drawing, and a new answer starting brings it back to peek", () => {
    const { result, rerender } = hook({ ...start, drawing: true });
    rerender({ ...start, drawing: true, selectedNodeId: "client:1" });
    expect(result.current[0]).toBe("peek");
    rerender({ ...start, selectedNodeId: "client:1" });
    act(() => result.current[1]("full"));
    rerender({ ...start, selectedNodeId: null, drawing: true });
    expect(result.current[0]).toBe("peek");
  });

  it("never lowers itself when a box is chosen from a raised sheet", () => {
    const { result, rerender } = hook();
    act(() => result.current[1]("full"));
    rerender({ ...start, selectedNodeId: "client:2" });
    expect(result.current[0]).toBe("full");
  });

  it("rises when an answer ends with nothing drawn, so the panel can say why", () => {
    const { result, rerender } = hook({ ...start, drawing: true, empty: true });
    rerender({ ...start, empty: true });
    expect(result.current[0]).toBe("half");
  });

  it("on a landscape phone: no half; a chosen box leaves the map in view, an empty answer opens it fully", () => {
    const { result, rerender } = hook({ ...start, landscape: true });
    rerender({ ...start, landscape: true, selectedNodeId: "client:1" });
    expect(result.current[0]).toBe("peek");
    const empty = hook({ ...start, landscape: true, drawing: true, empty: true });
    empty.rerender({ ...start, landscape: true, empty: true });
    expect(empty.result.current[0]).toBe("full");
    // turned sideways while at half: half is not offered, so it shows as peek
    const turned = hook();
    turned.rerender({ ...start, selectedNodeId: "client:1" });
    turned.rerender({ ...start, selectedNodeId: "client:1", landscape: true });
    expect(turned.result.current[0]).toBe("peek");
  });
});

describe("useMediaQuery", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is false where the browser has no matchMedia", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(renderHook(() => useMediaQuery("(max-width: 767px)")).result.current).toBe(false);
  });

  it("follows the query as it changes", () => {
    let matches = true;
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", (q: string) => ({
      media: q,
      get matches() { return matches; },
      addEventListener: (_: string, l: () => void) => listeners.add(l),
      removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    }));
    const { result } = renderHook(() => useMediaQuery("(max-width: 767px)"));
    expect(result.current).toBe(true);
    act(() => {
      matches = false;
      listeners.forEach((l) => l());
    });
    expect(result.current).toBe(false);
  });
});
