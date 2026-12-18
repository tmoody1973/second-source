// @vitest-environment jsdom
// Task 30b item 6: pressing a figure again, Escape, a new box or a changed panel each clear what the map shows.
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useFigureFocus } from "@/lib/workspace/use-figure-focus";

const F = { key: "tile|Reported|lda:a", refs: ["lda:a" as const], what: "$1, Reported" };

describe("useFigureFocus", () => {
  it("toggles on and off with the same figure, and Escape clears it", () => {
    const { result } = renderHook(() => useFigureFocus("client:1", "panel", "2026-12-18"));
    act(() => result.current.toggle!(F));
    expect(result.current.focus).toEqual(F);
    act(() => result.current.toggle!(F));
    expect(result.current.focus).toBeNull();
    act(() => result.current.toggle!(F));
    act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(result.current.focus).toBeNull();
  });

  it("belongs to its box and panel: another box or a changed panel shows nothing", () => {
    const { result, rerender } = renderHook(({ node, panel }) => useFigureFocus(node, panel, "2026-12-18"), { initialProps: { node: "client:1", panel: "a" } });
    act(() => result.current.toggle!(F));
    rerender({ node: "client:2", panel: "a" });
    expect(result.current.focus).toBeNull();
    rerender({ node: "client:1", panel: "b" });
    expect(result.current.focus).toBeNull();
  });
});
