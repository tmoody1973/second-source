// @vitest-environment jsdom
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LeadCard } from "@/components/testing/LeadCard";
import { WordingProvider } from "@/lib/plain/wording-context";
import { codeStep, expectNoAxeViolations, LDA_REF, personStep, renderTesting } from "./helpers";

afterEach(cleanup);
const FOOTER = "This screen shows records and dates. It does not say why anyone acted, or that anything was improper.";
const base = {
  leadId: "0200656a-c22b-464c-a506-6fe1932e4dde",
  headline: "A filing lists a foreign entity",
  patternName: "Foreign principal",
  evidenceRefs: [LDA_REF],
};

describe("LeadCard", () => {
  it("opens with Rule these out first above its steps, and carries the fixed footer", () => {
    renderTesting(<LeadCard {...base} status="open" steps={[codeStep(), personStep()]} />);
    const rule = screen.getByText("Rule these out first");
    const firstStep = screen.getByText(codeStep().question);
    expect(rule.compareDocumentPosition(firstStep) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText(FOOTER)).toBeTruthy();
    expect(screen.getByText("Open")).toBeTruthy();
    expect(screen.getByText("0 of 2 checked")).toBeTruthy();
  });

  it("a dropped lead stays rendered, greyed, with the dropping check's question and result text (rule 6)", () => {
    const dropper = codeStep({ state: "rules_it_out", resultText: "The filing names the principal on its own line." });
    const { container } = renderTesting(
      <LeadCard {...base} status="dropped" steps={[dropper, personStep()]} droppedBy={{ checkId: "fp_line", resultText: dropper.resultText as string }} />,
    );
    expect(screen.getByText(base.headline)).toBeTruthy();
    expect(container.querySelector('[data-status="dropped"]')).not.toBeNull();
    const dropped = within(screen.getByTestId("dropped-by"));
    expect(dropped.getByText(dropper.question)).toBeTruthy();
    expect(dropped.getByText("The filing names the principal on its own line.")).toBeTruthy();
    expect(screen.getByText(/^Dropped:/)).toBeTruthy();
    expect(screen.getByText(FOOTER)).toBeTruthy();
  });

  it("a holding lead says so", () => {
    renderTesting(<LeadCard {...base} status="holds" steps={[codeStep({ state: "does_not_rule_it_out", resultText: "Not found." })]} />);
    expect(screen.getByText("Holds: no check ruled it out")).toBeTruthy();
  });

  it("has no axe violations", async () => {
    const { container } = renderTesting(<LeadCard {...base} status="open" steps={[codeStep(), personStep()]} />);
    await expectNoAxeViolations(container);
  });

  it("Everyone reads the app-written headline in plain words (Task 31)", () => {
    renderTesting(
      <WordingProvider value={{ plain: true, bill: false }}>
        <LeadCard {...base} headline="The same wording appears in 6 filings from 1 registrants and 1 clients." status="open" steps={[codeStep()]} />
      </WordingProvider>,
    );
    expect(screen.getByRole("heading", { name: "The same wording appears in 6 forms from 1 lobbying firms and 1 organizations that hired them." })).toBeTruthy();
  });
});

