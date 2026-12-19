// @vitest-environment jsdom
// Phone plan Task 2: the bottom sheet (components/workspace/BottomSheet.tsx), when it raises itself
// (lib/workspace/use-phone-sheet.ts) and the breakpoint hook (lib/workspace/use-media-query.ts).
// Drag gestures, Enter and Space on the real button, and the snap motion are checked in a browser (tests/e2e/phone-map.spec.ts).
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BottomSheet } from "@/components/workspace/BottomSheet";
import type { Snap } from "@/lib/workspace/sheet-snap";
import { useFigureFocus } from "@/lib/workspace/use-figure-focus";
import { useMediaQuery } from "@/lib/workspace/use-media-query";
import { usePhoneSheet } from "@/lib/workspace/use-phone-sheet";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** jsdom lays nothing out, so the sheet never measures: give it a height, then wait for the slide to be switched on (two frames later). */
function measured() {
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(600);
}
const slides = (root: HTMLElement) => waitFor(() => expect(root.className).toContain("transition-transform"));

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

/** A sheet whose parent keeps its snap, as the workspace does: `setSnap` stands for a move the sheet did not make (a new answer). */
function live(start: Snap, inside: React.ReactNode = <button type="button">Inside the panel</button>) {
  let setSnap: (s: Snap) => void = () => {};
  function Live() {
    const [snap, set] = useState<Snap>(start);
    setSnap = set;
    return (
      <>
        <button type="button">Outside the sheet</button>
        <BottomSheet snap={snap} onSnap={set} peekLabel="Side panel">{inside}</BottomSheet>
      </>
    );
  }
  const view = render(<Live />);
  const handle = screen.getByRole("button", { name: /^Side panel/ });
  const root = view.container.querySelector<HTMLElement>('[data-testid="bottom-sheet"]')!;
  return { handle, root, row: handle.parentElement!, set: (s: Snap) => act(() => setSnap(s)) };
}
const press = (row: HTMLElement, id: number, y: number, primary = true) => fireEvent.pointerDown(row, { pointerId: id, button: 0, clientY: y, isPrimary: primary });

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
    fireEvent.pointerDown(row, { pointerId: 1, button: 0, clientY: 800, isPrimary: true });
    fireEvent.pointerMove(row, { pointerId: 1, clientY: 700 });
    fireEvent.pointerUp(row, { pointerId: 1, clientY: 700 });
    expect(s.onSnap).toHaveBeenCalledTimes(1); // the release settled it
    fireEvent.click(s.handle, { detail: 1 }); // a mouse's click after its drag
    expect(s.onSnap).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(row, { pointerId: 2, button: 0, clientY: 800, isPrimary: true });
    fireEvent.pointerUp(row, { pointerId: 2, clientY: 800 });
    fireEvent.pointerMove(row, { pointerId: 3, clientY: 700 }); // a stray move with no press: nothing
    expect(s.onSnap).toHaveBeenCalledTimes(1);
    cleanup();
    const t = sheet("peek");
    const trow = t.handle.parentElement!;
    fireEvent.pointerDown(trow, { pointerId: 4, button: 0, clientY: 800, isPrimary: true });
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
    const s = live("half");
    const inner = screen.getByText("Inside the panel");
    inner.focus();
    fireEvent.keyDown(inner, { key: "Escape" });
    expect(s.root.dataset.snap).toBe("peek");
    expect(document.activeElement).toBe(s.handle);
  });

  it("moves focus to the handle when a drag lowers it to peek from inside the body", () => {
    const s = live("half");
    screen.getByText("Inside the panel").focus();
    press(s.row, 1, 400);
    fireEvent.pointerMove(s.row, { pointerId: 1, clientY: 700 });
    fireEvent.pointerUp(s.row, { pointerId: 1, clientY: 700 }); // jsdom measures 0 px everywhere: every release lands on peek
    expect(s.root.dataset.snap).toBe("peek");
    expect(document.activeElement).toBe(s.handle);
  });

  it("moves focus to the handle when the sheet returns to peek by itself (a new answer started from a button in the panel)", () => {
    const s = live("full");
    screen.getByText("Inside the panel").focus();
    s.set("peek");
    expect(document.activeElement).toBe(s.handle);
  });

  it("never takes focus from outside the sheet", () => {
    const s = live("full");
    const outside = screen.getByText("Outside the sheet");
    outside.focus();
    s.set("peek");
    expect(document.activeElement).toBe(outside);
  });

  it("a second finger cannot take over a drag", () => {
    const s = live("half");
    press(s.row, 1, 400);
    press(s.row, 2, 100, false); // the second touch: not the primary pointer
    fireEvent.pointerMove(s.row, { pointerId: 1, clientY: 700 });
    expect(s.root.className).not.toContain("transition-transform"); // still dragging with the first finger
    fireEvent.pointerUp(s.row, { pointerId: 1, clientY: 700 });
    expect(s.root.dataset.snap).toBe("peek");
  });

  it("losing pointer capture ends the drag where it began, as a cancel does", async () => {
    measured();
    const s = live("half");
    await slides(s.root);
    press(s.row, 1, 400);
    fireEvent.pointerMove(s.row, { pointerId: 1, clientY: 700 });
    expect(s.root.className).not.toContain("transition-transform");
    fireEvent.lostPointerCapture(s.row, { pointerId: 1 });
    expect(s.root.className).toContain("transition-transform"); // at rest again
    fireEvent.pointerUp(s.row, { pointerId: 1, clientY: 700 });
    expect(s.root.dataset.snap).toBe("half"); // nothing settled
  });

  it("the button losing its touch capture to the row (as a drag starts) does not end the drag", () => {
    const s = live("half");
    press(s.row, 1, 400);
    fireEvent.pointerMove(s.row, { pointerId: 1, clientY: 700 });
    fireEvent.lostPointerCapture(s.handle, { pointerId: 1 }); // bubbles up from the button: the row has the capture now
    expect(s.root.className).not.toContain("transition-transform");
    fireEvent.pointerUp(s.row, { pointerId: 1, clientY: 700 });
    expect(s.root.dataset.snap).toBe("peek");
  });

  it("one Escape in a full sheet lowers it and leaves a highlighted figure on the map; with no sheet, Escape clears the figure", () => {
    const F = { key: "tile|Reported|lda:a", refs: ["lda:a" as const], what: "$1, Reported" };
    let fig: ReturnType<typeof useFigureFocus> | null = null;
    function Figure() {
      fig = useFigureFocus("client:1", "panel", null);
      return <button type="button">Figure</button>;
    }
    const s = live("full", <Figure />);
    act(() => fig!.toggle!(F));
    fireEvent.keyDown(screen.getByText("Figure"), { key: "Escape" });
    expect(s.root.dataset.snap).toBe("half");
    expect(fig!.focus).toEqual(F);
    cleanup();
    render(<Figure />);
    act(() => fig!.toggle!(F));
    fireEvent.keyDown(screen.getByText("Figure"), { key: "Escape" });
    expect(fig!.focus).toBeNull();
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

  it("waits below the screen with no slide until it has measured, so the first move to peek is never animated", () => {
    const root = sheet("peek").view.container.firstElementChild as HTMLElement; // jsdom measures nothing: still unmeasured
    expect(root.style.transform).toBe("translateY(100%)");
    expect(root.className).not.toContain("transition-transform");
  });

  it("snaps with a transition that reduced motion turns off", async () => {
    measured();
    const root = sheet("peek").view.container.firstElementChild as HTMLElement;
    await slides(root);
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

describe("BottomSheet landscape announcements", () => {
  const notice = <p role="status">Could not show this item (Table)</p>;
  const said = (view: { container: HTMLElement }) => view.container.querySelector<HTMLElement>('[data-testid="sheet-live"]');
  it("sideways at peek, the body is inert, so a polite line outside it repeats the panel's status text", async () => {
    const view = render(<BottomSheet snap="peek" onSnap={() => {}} peekLabel="Side panel" landscape>{notice}</BottomSheet>);
    const line = said(view)!;
    expect(line.getAttribute("aria-live")).toBe("polite");
    const body = document.getElementById(screen.getByRole("button", { name: /^Side panel/ }).getAttribute("aria-controls") ?? "")!;
    expect(body.contains(line)).toBe(false);
    await waitFor(() => expect(line.textContent).toBe("Could not show this item (Table)"));
  });
  it("says nothing when the sheet is open or the phone is upright (the panel itself is then heard)", async () => {
    const open = render(<BottomSheet snap="full" onSnap={() => {}} peekLabel="Side panel" landscape>{notice}</BottomSheet>);
    expect(said(open)!.textContent).toBe("");
    cleanup();
    const upright = render(<BottomSheet snap="peek" onSnap={() => {}} peekLabel="Side panel">{notice}</BottomSheet>);
    expect(said(upright)!.textContent).toBe("");
  });
  it("a notice that arrives while it sits at peek is announced", async () => {
    function Late() {
      const [on, set] = useState(false);
      return <><button type="button" onClick={() => set(true)}>arrive</button><BottomSheet snap="peek" onSnap={() => {}} peekLabel="Side panel" landscape>{on ? notice : null}</BottomSheet></>;
    }
    const view = render(<Late />);
    expect(said(view)!.textContent).toBe("");
    fireEvent.click(screen.getByText("arrive"));
    await waitFor(() => expect(said(view)!.textContent).toBe("Could not show this item (Table)"));
  });
});
