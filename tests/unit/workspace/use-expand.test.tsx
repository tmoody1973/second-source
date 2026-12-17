// @vitest-environment jsdom
// Review I3 (task 23): Go deeper, Try again or a repair empties the panel while it is expanded. The dialog must close and stay
// closed: no Tab trap left behind on the ordinary sidebar, and no modal reopening by itself when the next panel streams in.
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useExpand } from "@/components/workspace/use-expand";

describe("useExpand", () => {
  it("closes when the panel empties, and stays closed when the next panel arrives", () => {
    const { result, rerender } = renderHook(({ enabled }) => useExpand(enabled), { initialProps: { enabled: true } });
    act(() => result.current.toggle());
    expect(result.current.expanded).toBe(true);
    rerender({ enabled: false }); // startPanel: the panel is empty
    expect(result.current.expanded).toBe(false);
    rerender({ enabled: true }); // the new panel's first statement
    expect(result.current.expanded).toBe(false);
  });

  it("leaves no Tab trap behind once the panel empties", () => {
    const { result, rerender } = renderHook(({ enabled }) => useExpand(enabled), { initialProps: { enabled: true } });
    const root = document.createElement("aside");
    root.innerHTML = "<button>a</button><button>b</button>";
    document.body.append(root);
    result.current.dialogRef.current = root;
    act(() => result.current.toggle());
    rerender({ enabled: false });
    const tab = new KeyboardEvent("keydown", { key: "Tab", cancelable: true });
    document.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
    root.remove();
  });
});
