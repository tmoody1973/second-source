// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CheckSteps } from "@/components/testing/CheckSteps";
import { codeStep, expectNoAxeViolations, LDA_REF, personStep, renderTesting, stubTools } from "./helpers";

afterEach(cleanup);
const LEAD = "0200656a-c22b-464c-a506-6fe1932e4dde";

describe("CheckSteps", () => {
  it("Run check calls run_check once with the lead and check ids, and shows the returned result text", async () => {
    const { tools, calls } = stubTools({
      run_check: () => ({ outcome: { state: "rules_it_out", resultText: "The filing names the principal on its own line.", evidenceRefs: [LDA_REF] } }),
    });
    renderTesting(<CheckSteps leadId={LEAD} steps={[codeStep(), codeStep({ id: "x2", question: "Second question?" })]} />, tools);
    expect(screen.getAllByRole("button", { name: "Run check" })).toHaveLength(2);
    expect(screen.getByText("0 of 2 checked")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Run check" })[0] as HTMLElement);
    expect(await screen.findByText("The filing names the principal on its own line.")).toBeTruthy();
    expect(calls).toHaveBeenCalledTimes(1);
    expect(calls).toHaveBeenCalledWith("run_check", { leadId: LEAD, checkId: "fp_line" });
    expect(screen.getAllByRole("button", { name: "Run check" })).toHaveLength(1);
    expect(screen.getByText("1 of 2 checked")).toBeTruthy();
  });

  it("a needs_you step has no Run check button; its two answers call run_check with personAnswer", async () => {
    const { tools, calls } = stubTools({
      run_check: () => ({ outcome: { state: "does_not_rule_it_out", resultText: "Answered by a person.", evidenceRefs: [] } }),
    });
    renderTesting(<CheckSteps leadId={LEAD} steps={[personStep({ evidenceRefs: [LDA_REF] })]} />, tools);
    expect(screen.queryByRole("button", { name: "Run check" })).toBeNull();
    expect(screen.getByText("Needs you")).toBeTruthy();
    expect(screen.getByText("The filing lists a foreign entity.")).toBeTruthy();
    expect(screen.getByRole("link", { name: /lda:/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rules it out" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Does not rule it out" }));
    await waitFor(() => expect(calls).toHaveBeenCalledWith("run_check", { leadId: LEAD, checkId: "fp_fara", personAnswer: "does_not_rule_it_out" }));
    expect(await screen.findByText("Answered by a person.")).toBeTruthy();
  });

  it("a tool error shows Could not check on the step, with a retry; it is never a silent no-op", async () => {
    let fail = true;
    const { tools, calls } = stubTools({
      run_check: () => { if (fail) throw new Error("boom"); return { outcome: { state: "rules_it_out", resultText: "Done.", evidenceRefs: [] } }; },
    });
    renderTesting(<CheckSteps leadId={LEAD} steps={[codeStep()]} />, tools);
    fireEvent.click(screen.getByRole("button", { name: "Run check" }));
    expect(await screen.findByText(/Could not check/)).toBeTruthy();
    expect(screen.queryByText("Done.")).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Done.")).toBeTruthy();
    expect(calls).toHaveBeenCalledTimes(2);
  });

  it("with no run_check tool provided, a tap still says Could not check", async () => {
    renderTesting(<CheckSteps leadId={LEAD} steps={[codeStep()]} />);
    fireEvent.click(screen.getByRole("button", { name: "Run check" }));
    expect(await screen.findByText(/Could not check/)).toBeTruthy();
  });

  it("answered and could_not_check steps keep their state words; no motive wording", () => {
    const { container } = renderTesting(<CheckSteps leadId={LEAD} steps={[codeStep({ state: "rules_it_out", resultText: "Ruled out." }), codeStep({ id: "b", state: "could_not_check", resultText: "lda.gov did not answer." })]} />);
    expect(screen.getByText("1 of 2 checked")).toBeTruthy();
    expect(screen.getByText("Ruled out.")).toBeTruthy();
    expect(container.textContent).not.toMatch(/\b(improper|illegal|motive|intent)\b/i);
  });

  it("has no axe violations", async () => {
    const { container } = renderTesting(<CheckSteps leadId={LEAD} steps={[codeStep(), personStep({ evidenceRefs: [LDA_REF] })]} />);
    await expectNoAxeViolations(container);
  });
});
