// @vitest-environment jsdom
// Task 30b, f: at 1024 wide the full legend took about 190px of the map column and covered boxes. Below 1280 wide the solid and
// dashed lines stay in words, always; the rest folds into one "More of the key" control, opened with a press.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Legend } from "@/components/map/Legend";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const width = (wide: boolean) =>
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: wide && q.includes("1280"), media: q, addEventListener: () => {}, removeEventListener: () => {} }));

describe("the legend", () => {
  it("at 1280 wide and up shows every line, with no fold", () => {
    width(true);
    render(<Legend />);
    const g = screen.getByRole("group", { name: "Legend" });
    expect(g.querySelector("details")?.open).toBe(true);
    expect(within(g).getByText("Coral outline: selected")).toBeTruthy();
  });

  it("below 1280 keeps solid and dashed in view and folds the rest behind a real control", () => {
    width(false);
    render(<Legend />);
    const g = screen.getByRole("group", { name: "Legend" });
    const details = g.querySelector("details")!;
    expect(details.open).toBe(false);
    const outside = [...g.children].filter((c) => c !== details).map((c) => c.textContent);
    expect(outside).toEqual(["Solid line: one filed record", "Dashed line: inferred, needs a check"]);
    const summary = within(g).getByText(/^More of the key \(6\)$/);
    expect(summary.tagName).toBe("SUMMARY");
    fireEvent.click(summary);
    expect(details.open).toBe(true);
  });
});
