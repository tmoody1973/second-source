// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TierChip } from "@/components/testing/TierChip";
import { VerdictChip } from "@/components/testing/VerdictChip";
import { expectNoAxeViolations, renderTesting } from "./helpers";

afterEach(cleanup);

describe("VerdictChip and TierChip", () => {
  it("say exactly the brief's words", () => {
    const { rerender } = renderTesting(<VerdictChip status="open" />);
    expect(screen.getByText("Open")).toBeTruthy();
    rerender(<VerdictChip status="holds" />);
    expect(screen.getByText("Holds: no check ruled it out")).toBeTruthy();
    rerender(<VerdictChip status="dropped" reason="the filing names the principal on its own line" />);
    expect(screen.getByText("Dropped: the filing names the principal on its own line")).toBeTruthy();
  });

  it("a dropped chip with no reason still says Dropped", () => {
    renderTesting(<VerdictChip status="dropped" />);
    expect(screen.getByText("Dropped")).toBeTruthy();
  });

  it("TierChip names the four tiers", () => {
    const words = ["ground_truth", "corroborated", "tentative", "lead"] as const;
    const seen = words.map((tier) => { const { unmount } = renderTesting(<TierChip tier={tier} />); const t = document.body.textContent; unmount(); return t; });
    expect(seen).toEqual(["On the record", "Corroborated", "Tentative", "Lead"]);
  });

  it("have no axe violations", async () => {
    const { container } = renderTesting(<div><VerdictChip status="holds" /><TierChip tier="tentative" /></div>);
    await expectNoAxeViolations(container);
  });
});
