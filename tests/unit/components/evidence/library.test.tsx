// @vitest-environment jsdom
import { Renderer } from "@openuidev/react-lang";
import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { evidenceUiLibrary } from "@/lib/openui/library";
import { LDA_REF, LDA_URL, renderWith } from "./helpers";

afterEach(cleanup);

describe("evidence components in the OpenUI library", () => {
  it("registers all ten components", () => {
    const json = JSON.stringify(evidenceUiLibrary.toJSONSchema());
    for (const n of ["SourceChip", "StatTile", "Ledger", "Timeline", "FilingCard", "CareerLine", "PeerComparison", "MemberCard", "NoRecords", "CouldNotCheck"]) expect(json).toContain(n);
  });

  it("draws a StatTile from an OpenUI program, linking to the record's stored url", () => {
    const { container, getByRole } = renderWith(<Renderer response={`root = StatTile("120,000", "USD", "Lobbying income, whole filing, all issues", "${LDA_REF}")`} library={evidenceUiLibrary} />);
    expect(container.textContent).toContain("120,000");
    expect(getByRole("link").getAttribute("href")).toBe(LDA_URL);
  });

  it("draws a Ledger from object-literal rows and keeps the 'on behalf of' row out of the total", () => {
    const rows = `[{date: "2025-03-04", from: "A", to: "B", amountUsd: 100, amountLabel: "whole filing, all issues", sourceRef: "${LDA_REF}"}, {date: "2025-03-05", from: "C ON BEHALF OF D", to: "B", amountUsd: 40, amountLabel: "whole filing, all issues", onBehalfOf: true, sourceRef: "${LDA_REF}"}]`;
    const { getByTestId, getByRole } = renderWith(<Renderer response={`root = Ledger(${rows}, null, true)`} library={evidenceUiLibrary} />);
    expect(getByTestId("ledger-total").textContent).toContain("$100");
    expect(getByTestId("ledger-total").textContent).not.toContain("$140");
    expect(getByRole("heading", { name: "subcontracts, not counted" })).toBeTruthy();
  });

  it("says 'Could not show this item (StatTile)' when props do not fit and the reply is complete", () => {
    const { container } = renderWith(<Renderer response={`root = StatTile("1", "USD", "x", "not-a-ref")`} library={evidenceUiLibrary} />);
    expect(container.textContent).toContain("Could not show this item (StatTile)");
  });

  it("draws nothing for props that do not fit while the reply is still streaming", () => {
    const { container } = renderWith(<Renderer response={`root = StatTile("1", "USD", "x", "not-a-ref")`} library={evidenceUiLibrary} isStreaming />);
    expect(container.textContent).toBe("");
  });
});
