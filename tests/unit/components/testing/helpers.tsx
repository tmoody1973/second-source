// Shared by the testing-component tests: a stub toolProvider function map that records its calls, plus real recorded refs.
import type { ReactElement } from "react";
import { vi } from "vitest";
import { ToolProvider, type ToolMap } from "@/components/testing/tool-context";
import type { CheckStepData } from "@/lib/openui/testing-schema";
import { renderWith } from "../evidence/helpers";

export { LDA_REF, LDA_REF_2, FEC_REF, expectNoAxeViolations } from "../evidence/helpers";

export const stubTools = (impl: Record<string, (args: Record<string, unknown>) => unknown>): { tools: ToolMap; calls: ReturnType<typeof vi.fn> } => {
  const calls = vi.fn();
  const tools: ToolMap = Object.fromEntries(
    Object.entries(impl).map(([name, fn]) => [name, async (args: Record<string, unknown>) => { calls(name, args); return fn(args); }]),
  );
  return { tools, calls };
};

export const renderTesting = (ui: ReactElement, tools: ToolMap = {}) => renderWith(<ToolProvider tools={tools}>{ui}</ToolProvider>);

// Questions as the revolving-door and foreign-principal checks word them (lib/checks); the tests only need real-looking text.
export const codeStep = (over: Partial<CheckStepData> = {}): CheckStepData => ({
  id: "fp_line", question: "Does the filing's own line name the foreign principal?", state: "not_run", settledBy: "code", ...over,
});
export const personStep = (over: Partial<CheckStepData> = {}): CheckStepData => ({
  id: "fp_fara", question: "Is the principal registered under FARA?", state: "needs_you", settledBy: "person",
  resultText: "The filing lists a foreign entity.", ...over,
});
