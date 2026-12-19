// @vitest-environment jsdom
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Ledger } from "@/components/evidence/Ledger";
import { FEC_REF, FEC_REF_2, LDA_REF_2, expectNoAxeViolations, renderWith, row } from "./helpers";

afterEach(cleanup);

const counted = [row({ amountUsd: 100000 }), row({ amountUsd: 20000, sourceRef: LDA_REF_2, date: "2025-06-18" })];
const obo = row({ from: "CAPITOL DOME ADVOCACY ON BEHALF OF ASCAP", amountUsd: 50000, onBehalfOf: true, sourceRef: LDA_REF_2 });

describe("Ledger", () => {
  it("totals only counted rows and lists 'on behalf of' rows in their own group (decision 012)", () => {
    renderWith(<Ledger rows={[...counted, obo]} total />);
    expect(screen.getByRole("heading", { name: "subcontracts, not counted" })).toBeTruthy();
    const total = screen.getByTestId("ledger-total");
    expect(total.textContent).toContain("$120,000");
    expect(total.textContent).not.toContain("$170,000");
    const sub = screen.getByRole("region", { name: "subcontracts, not counted" });
    expect(within(sub).getByText("$50,000")).toBeTruthy();
    expect(within(sub).getByText(/CAPITOL DOME ADVOCACY ON BEHALF OF ASCAP/)).toBeTruthy();
  });

  it("does not decide subcontract status from the words in a name", () => {
    renderWith(<Ledger rows={[row({ from: "SMITH ON BEHALF OF JONES", amountUsd: 5000 })]} total />);
    expect(screen.getByTestId("ledger-total").textContent).toContain("$5,000");
    expect(screen.queryByRole("heading", { name: "subcontracts, not counted" })).toBeNull();
  });

  it("shows the label beside every amount", () => {
    renderWith(<Ledger rows={[...counted, obo]} />);
    expect(screen.getAllByText("whole filing, all issues")).toHaveLength(3);
  });

  it("shows both sides of a donation as two rows, each labelled by who filed it (data rule 5)", () => {
    const committee = row({ from: "C00228296", to: "SEN. COONS", amountUsd: 3500, amountLabel: "contribution", filedBy: "committee", sourceRef: FEC_REF });
    const campaign = { ...committee, filedBy: "campaign" as const, sourceRef: FEC_REF_2 };
    renderWith(<Ledger rows={[committee, campaign]} total />);
    expect(screen.getAllByText("Filed by the committee")).toHaveLength(1);
    expect(screen.getAllByText("Filed by the campaign")).toHaveLength(1);
    expect(screen.getAllByRole("row")).toHaveLength(3); // header + two data rows; never merged into one
  });

  it("never adds the two sides of one donation: a separate total per side, each $3,500, never $7,000", () => {
    const committee = row({ from: "C00228296", to: "SEN. COONS", amountUsd: 3500, amountLabel: "contribution", filedBy: "committee", sourceRef: FEC_REF });
    const campaign = { ...committee, filedBy: "campaign" as const, sourceRef: FEC_REF_2 };
    const { container } = renderWith(<Ledger rows={[committee, campaign]} total />);
    expect(screen.getByTestId("ledger-total-committee").textContent).toContain("$3,500");
    expect(screen.getByTestId("ledger-total-committee").textContent).toContain("Filed by the committee");
    expect(screen.getByTestId("ledger-total-campaign").textContent).toContain("$3,500");
    expect(screen.getByTestId("ledger-total-campaign").textContent).toContain("Filed by the campaign");
    expect(screen.queryByTestId("ledger-total")).toBeNull();
    expect(container.textContent).not.toContain("$7,000");
  });

  it("keeps the plain total for rows with no filedBy beside the per-side totals", () => {
    const side = row({ amountUsd: 3500, amountLabel: "contribution", filedBy: "committee", sourceRef: FEC_REF });
    renderWith(<Ledger rows={[...counted, side]} total />);
    expect(screen.getByTestId("ledger-total").textContent).toContain("$120,000");
    expect(screen.getByTestId("ledger-total-committee").textContent).toContain("$3,500");
  });

  it("uses sourceLabel as the link text when a row has one, else the ref", () => {
    renderWith(<Ledger rows={[row({ sourceLabel: "LDA Q1 2025 filing" }), row({ sourceRef: LDA_REF_2 })]} />);
    expect(screen.getByRole("link", { name: /LDA Q1 2025 filing/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: new RegExp(LDA_REF_2) })).toBeTruthy();
  });

  it("says no records found for an empty ledger and never a $0 total", () => {
    const { container } = renderWith(<Ledger rows={[]} total />);
    expect(container.textContent).toContain("No records found");
    expect(container.textContent).not.toContain("$0");
  });

  it("groups rows by recipient when asked", () => {
    renderWith(<Ledger rows={[row({ to: "A" }), row({ to: "B" }), row({ to: "A", amountUsd: 1 })]} groupBy="to" />);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["A", "B"]);
  });

  it("passes axe", async () => {
    const { container } = renderWith(<Ledger rows={[...counted, obo]} total groupBy="to" />);
    await expectNoAxeViolations(container);
  });
});
