// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { Renderer } from "@openuidev/react-lang";
import { afterEach, describe, expect, it } from "vitest";
import { libraryFor } from "@/lib/openui/persons";
import { RecordProvider } from "@/lib/records/record-context";
import { expectNoAxeViolations, LDA_REF } from "./evidence/helpers";

afterEach(cleanup);
const wrap = (program: string, person: Parameters<typeof libraryFor>[0] = "reporter") =>
  render(
    <RecordProvider value={{ recordFor: () => null, onRetry: () => {} }}>
      <Renderer response={program} library={libraryFor(person)} />
    </RecordProvider>,
  );

describe("Panel, Stack and TextBlock", () => {
  const program = `root = Panel("DLA PIPER LLP (US)", [t1], "Lobbying firm")\nt1 = TextBlock("A registration posted 2026-01-15 lists one client.")`;

  it("a Panel shows its tag, its title as a heading and its children", () => {
    wrap(program);
    expect(screen.getByRole("heading", { name: "DLA PIPER LLP (US)" })).toBeTruthy();
    expect(screen.getByText("Lobbying firm")).toBeTruthy();
    expect(screen.getByText(/lists one client/)).toBeTruthy();
  });

  it("a Stack holds the panel", () => {
    wrap(`root = Stack([p])\np = Panel("Title", [t1])\nt1 = TextBlock("Plain words.")`);
    expect(screen.getByRole("heading", { name: "Title" })).toBeTruthy();
    expect(screen.getByText("Plain words.")).toBeTruthy();
  });

  it("has no axe violations", async () => {
    const { container } = wrap(program);
    await expectNoAxeViolations(container);
  });
});

describe("the broadcast library draws the large variant", () => {
  const program = `root = StatTile(12, "filings", "Registrations in 2026", "${LDA_REF}")`;

  it("a StatTile figure is 88px and every other text is at least 28px", () => {
    const { container } = wrap(program, "broadcast");
    expect(container.querySelector("[data-figure]")?.className).toContain("text-[88px]");
    expect(container.querySelector('[data-size="large"]')?.className).toContain("text-[28px]");
  });

  it("the reporter library leaves the figure at the ordinary size", () => {
    const { container } = wrap(program, "reporter");
    expect(container.querySelector('[data-size="large"]')).toBeNull();
    expect(container.querySelector("[data-figure]")?.className).not.toContain("88px");
  });
});
