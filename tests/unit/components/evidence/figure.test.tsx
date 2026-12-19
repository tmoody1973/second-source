// @vitest-environment jsdom
// Task 30b items 6 and 7 on the panel's side: a stat tile or a bar is a real toggle that asks the map to show its filings, and
// each copies a citation written by code.
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Bars } from "@/components/evidence/Bars";
import { FigureProvider, type FigureFocus } from "@/components/evidence/figure-context";
import { LargeFrame } from "@/components/evidence/size";
import { StatTile } from "@/components/evidence/StatTile";
import { LDA_REF, LDA_REF_2, LDA_URL, LDA_URL_2, expectNoAxeViolations, renderWith } from "./helpers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const tile = <StatTile value={740000} unit="USD" label="Reported income and expenses" sub="6 reports, whole filing, all issues" sourceRefs={[LDA_REF, LDA_REF_2]} />;
const withFigures = (ui: React.ReactElement, focus: FigureFocus | null = null, toggle = vi.fn()) =>
  ({ toggle, ...renderWith(<FigureProvider value={{ focus, toggle, accessed: "2026-12-18" }}>{ui}</FigureProvider>) });

describe("a stat tile shows its filings on the map", () => {
  it("is a toggle button holding the figure and label, outside which its filing links stay", async () => {
    const { toggle, container } = withFigures(tile);
    const b = screen.getByRole("button", { name: /Reported income and expenses.*Show its filings on the map/ });
    expect(b.getAttribute("aria-pressed")).toBe("false");
    expect(b.querySelector("a, summary")).toBeNull();
    fireEvent.click(b);
    expect(toggle).toHaveBeenCalledWith({ key: expect.stringContaining("Reported income and expenses"), refs: [LDA_REF, LDA_REF_2], what: "$740,000, Reported income and expenses" });
    await expectNoAxeViolations(container);
  });

  it("pressed when it is the figure the map shows, with a coral border", () => {
    const key = `tile|Reported income and expenses|${LDA_REF},${LDA_REF_2}`;
    const { container } = withFigures(tile, { key, refs: [LDA_REF, LDA_REF_2], what: "x" });
    expect(screen.getByRole("button", { name: /Shown on the map; press again or Escape to clear/ }).getAttribute("aria-pressed")).toBe("true");
    expect((container.firstElementChild as HTMLElement).className).toContain("border-coral");
  });

  it("is plain text without the workspace, and on broadcast's large tiles", () => {
    renderWith(tile);
    expect(screen.queryByRole("button", { name: /Show its filings/ })).toBeNull();
    cleanup();
    withFigures(<LargeFrame>{tile}</LargeFrame>);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("Copy citation", () => {
  it("copies the code-written citation with every filing's link, and says Copied", async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    withFigures(tile);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy citation for $740,000, Reported income and expenses" })));
    expect(writeText).toHaveBeenCalledWith(
      `$740,000, reported income and expenses (6 reports, whole filing, all issues), across 2 filings, Senate LDA, accessed Dec 18, 2026.\n${LDA_URL}\n${LDA_URL_2}`,
    );
    expect(screen.getByRole("status").textContent).toBe("Copied");
  });

  it("when the browser refuses, shows the citation to select by hand", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: async () => Promise.reject(new Error("denied")) } });
    withFigures(tile);
    fireEvent.click(screen.getByRole("button", { name: /^Copy citation/ }));
    const box = await waitFor(() => screen.getByLabelText("Could not copy. Select the citation below and copy it."));
    expect((box as HTMLTextAreaElement).value.startsWith("$740,000, reported income and expenses")).toBe(true);
  });
});

describe("a bar", () => {
  const bars = <Bars measure="reported income or expenses, whole filing, all issues" unit="USD" bars={[{ label: "ANTHROPIC, PBC", value: 740000, sourceRefs: [LDA_REF, LDA_REF_2], note: "6 filings" }]} />;

  it("is a toggle for its own filings, and copies its citation", async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const { toggle } = withFigures(bars);
    fireEvent.click(screen.getByRole("button", { name: /^ANTHROPIC, PBC.*Show its filings on the map/ }));
    expect(toggle).toHaveBeenCalledWith(expect.objectContaining({ refs: [LDA_REF, LDA_REF_2], what: "ANTHROPIC, PBC: $740,000" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy citation for ANTHROPIC, PBC: $740,000" })));
    expect(writeText.mock.calls[0]?.[0]).toMatch(/^ANTHROPIC, PBC: \$740,000, reported income or expenses, whole filing, all issues \(6 filings\), across 2 filings, Senate LDA, accessed Dec 18, 2026\.\n/);
  });
});
