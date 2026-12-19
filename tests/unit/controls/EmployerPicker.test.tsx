// @vitest-environment jsdom
// The employer picker (Task 11, decision 066): the spellings FEC's employer summary listed for a company not set up, for a
// person to tick before any board is built. The spellings and counts below are FEC's own, from the summary read live on
// 2026-12-19 (tests/fixtures/fec/by-employer-anthropic-2026-page1.json).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EmployerPicker } from "@/components/controls/EmployerPicker";
import type { StreamEvent } from "@/lib/stream/events";
import { expectNoAxeViolations } from "../components/evidence/helpers";

afterEach(cleanup);

type Ev = Extract<StreamEvent, { type: "committee_employers" }>;
const FOUND: Ev = {
  type: "committee_employers", committeeCode: "SSBK", company: "Anthropic", confirmed: null,
  found: { status: "found", cycle: 2026, partial: { read: 100, of: 712 }, spellings: [
    { spelling: "ANTHROPIC", giftCount: 1725, ticked: true },
    { spelling: "ANTHROPIC PBC", giftCount: 135, ticked: false },
    { spelling: "ANTHROPIC, PBC", giftCount: 1, ticked: false },
  ] },
};
const BANNED = ["received money", "donated by", "influence", "lobbied for", "lobbied against", "on behalf of the hearing", "bought", "paid off", "owned by", "controls"];
const box = (name: string) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const build = () => screen.getByRole("button", { name: "Build the board" }) as HTMLButtonElement;

describe("EmployerPicker", () => {
  it("is a fieldset whose legend asks which spellings count, with a labelled checkbox and FEC's count for each spelling", async () => {
    const { container } = render(<EmployerPicker choice={FOUND} onBuild={() => {}} onRetry={() => {}} />);
    expect(screen.getByRole("group", { name: "Which employer spellings count as Anthropic?" })).toBeTruthy();
    expect(box("ANTHROPIC").checked).toBe(true);
    expect(box("ANTHROPIC PBC").checked).toBe(false); // not the typed name or its family: the person decides
    // A partial read sums only the rows read, so the count can be lower than FEC's: it never says "FEC's count" then.
    expect(screen.getByRole("checkbox", { description: "1,725 gifts in the rows read (FEC may list more)" })).toBe(box("ANTHROPIC"));
    expect(screen.getByText("1 gift in the rows read (FEC may list more)")).toBeTruthy();
    expect(container.textContent).not.toMatch(/FEC's count/);
    expect(container.textContent).toMatch(/first 100 of the 712 rows/);
    expect(container.textContent).toMatch(/summed from the rows read, so they can be lower than FEC's own/);
    await expectNoAxeViolations(container);
  });

  it("a whole read gives FEC's own count", async () => {
    const whole: Ev = { ...FOUND, found: FOUND.found.status === "found" ? { ...FOUND.found, partial: null } : FOUND.found };
    const { container } = render(<EmployerPicker choice={whole} onBuild={() => {}} onRetry={() => {}} />);
    expect(screen.getByRole("checkbox", { description: "1,725 gifts on file (FEC's count)" })).toBe(box("ANTHROPIC"));
    expect(container.textContent).toMatch(/The counts are FEC's own across every committee/);
    await expectNoAxeViolations(container);
  });

  it("builds from exactly the ticked spellings", () => {
    const onBuild = vi.fn();
    render(<EmployerPicker choice={FOUND} onBuild={onBuild} onRetry={() => {}} />);
    fireEvent.click(box("ANTHROPIC, PBC"));
    fireEvent.click(build());
    expect(onBuild).toHaveBeenCalledWith(["ANTHROPIC", "ANTHROPIC, PBC"]);
  });

  it("unticking everything disables the build and says why, tied to the button", () => {
    const onBuild = vi.fn();
    render(<EmployerPicker choice={FOUND} onBuild={onBuild} onRetry={() => {}} />);
    fireEvent.click(box("ANTHROPIC"));
    expect(build().disabled).toBe(true);
    const why = screen.getByText("Tick at least one spelling to build the board.");
    expect(build().getAttribute("aria-describedby")).toContain(why.id);
    fireEvent.click(build());
    expect(onBuild).not.toHaveBeenCalled();
  });

  it("each checkbox and button is at least 44px tall and shows a coral focus ring", () => {
    render(<EmployerPicker choice={FOUND} onBuild={() => {}} onRetry={() => {}} />);
    const label = box("ANTHROPIC").closest("label")!;
    expect(label.className).toMatch(/min-h-11/);
    expect(build().className).toMatch(/min-h-11/);
    expect(build().className).toMatch(/focus-visible:outline-coral/);
  });

  it("none found says so plainly, with no checkbox and no build", () => {
    render(<EmployerPicker choice={{ ...FOUND, found: { status: "none", cycle: 2026 } }} onBuild={() => {}} onRetry={() => {}} />);
    expect(screen.getByText(/No employer spellings were found for Anthropic/)).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Build the board" })).toBeNull();
  });

  it("a failed read says could not check, never none, and offers a retry", () => {
    const onRetry = vi.fn();
    const { container } = render(<EmployerPicker choice={{ ...FOUND, found: { status: "could_not_check" } }} onBuild={() => {}} onRetry={onRetry} />);
    expect(container.textContent).toMatch(/Could not check/);
    expect(container.textContent).not.toMatch(/no employer spellings were found|no records found/i);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("after a pick it names the spellings the board was built from", () => {
    const picked: Ev = { ...FOUND, confirmed: ["ANTHROPIC", "ANTHROPIC PBC"], found: { ...FOUND.found, spellings: FOUND.found.status === "found" ? FOUND.found.spellings.map((s) => ({ ...s, ticked: s.spelling !== "ANTHROPIC, PBC" })) : [] } as Ev["found"] };
    const { container } = render(<EmployerPicker choice={picked} onBuild={() => {}} onRetry={() => {}} />);
    expect(container.textContent).toMatch(/The board below counts gifts filed under ANTHROPIC and ANTHROPIC PBC/);
    expect(box("ANTHROPIC PBC").checked).toBe(true);
  });

  it("says how lobbying clients are matched, and holds no banned phrase and no total", () => {
    for (const found of [FOUND.found, { status: "none", cycle: 2026 } as const, { status: "could_not_check" } as const]) {
      const { container, unmount } = render(<EmployerPicker choice={{ ...FOUND, found }} onBuild={() => {}} onRetry={() => {}} />);
      const text = (container.textContent ?? "").toLowerCase();
      for (const b of BANNED) expect(text, b).not.toContain(b);
      expect(text).not.toMatch(/total/);
      unmount();
    }
    render(<EmployerPicker choice={FOUND} onBuild={() => {}} onRetry={() => {}} />);
    expect(screen.getByText(/Lobbying records count only under the client name Anthropic/)).toBeTruthy();
  });

  it("a busy build disables the button", () => {
    render(<EmployerPicker choice={FOUND} onBuild={() => {}} onRetry={() => {}} busy />);
    expect(build().disabled).toBe(true);
  });
});
