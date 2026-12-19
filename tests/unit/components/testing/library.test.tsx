// @vitest-environment jsdom
import { Renderer } from "@openuidev/react-lang";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { testingUiLibrary } from "@/lib/openui/library";
import { LDA_REF, renderTesting } from "./helpers";

afterEach(cleanup);

describe("testing components in the OpenUI library", () => {
  it("registers all six", () => {
    const json = JSON.stringify(testingUiLibrary.toJSONSchema());
    for (const n of ["LeadCard", "CheckSteps", "VerdictChip", "TierChip", "NearMatch", "EntityPicker"]) expect(json).toContain(n);
  });

  it("draws a VerdictChip from a program", () => {
    renderTesting(<Renderer response={`root = VerdictChip("holds")`} library={testingUiLibrary} />);
    expect(screen.getByText("Holds: no check ruled it out")).toBeTruthy();
  });

  it("draws a LeadCard whose Run check button exists, from object-literal steps", () => {
    const steps = `[{id: "fp_line", question: "Does the line name it?", state: "not_run", settledBy: "code"}]`;
    renderTesting(<Renderer response={`root = LeadCard("l1", "A headline", "Foreign principal", ["${LDA_REF}"], "open", ${steps})`} library={testingUiLibrary} />);
    expect(screen.getByRole("button", { name: "Run check" })).toBeTruthy();
    expect(screen.getByText("Rule these out first")).toBeTruthy();
  });

  it("EntityPicker sets $selectedEntity, and picking one marks only that one", () => {
    const cands = `[{nodeId: "client:70608", label: "FIVETRAN INC.", detail: "Client id 70608", sourceRef: "${LDA_REF}"}, {nodeId: "client:73516", label: "FIVETRAN, INC.", detail: "Client id 73516", sourceRef: "${LDA_REF}"}]`;
    renderTesting(<Renderer response={`$selectedEntity = ""\nroot = EntityPicker("Fivetran", ${cands}, $selectedEntity)`} library={testingUiLibrary} />);
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    fireEvent.click(radios[1] as HTMLElement);
    expect((screen.getAllByRole("radio") as HTMLInputElement[]).map((r) => r.checked)).toEqual([false, true]);
  });
});
