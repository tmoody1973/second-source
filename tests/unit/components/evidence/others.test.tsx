// @vitest-environment jsdom
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CareerLine } from "@/components/evidence/CareerLine";
import { FilingCard } from "@/components/evidence/FilingCard";
import { PeerComparison } from "@/components/evidence/PeerComparison";
import { StatTile } from "@/components/evidence/StatTile";
import { Timeline } from "@/components/evidence/Timeline";
import { CONGRESS_REF, FEC_REF, LDA_REF, LDA_REF_2, LDA_URL, expectNoAxeViolations, renderWith } from "./helpers";

afterEach(cleanup);

describe("StatTile", () => {
  it("shows the figure, unit and label with a link to its record", async () => {
    const { container } = renderWith(<StatTile value="120,000" unit="USD" label="Lobbying income, whole filing, all issues" sourceRef={LDA_REF} />);
    expect(screen.getByText("120,000")).toBeTruthy();
    expect(screen.getByText("USD")).toBeTruthy();
    expect(screen.getByText("Lobbying income, whole filing, all issues")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe(LDA_URL);
    await expectNoAxeViolations(container);
  });
});

describe("Timeline", () => {
  const events = [
    { date: "2025-06-18", label: "Referred to committee", kind: "bill_action" as const, sourceRef: CONGRESS_REF },
    { date: "2025-03-04", label: "Contribution filed", kind: "donation" as const, sourceRef: FEC_REF },
    { date: "2025-04-09", label: "Bill introduced", kind: "bill_action" as const, sourceRef: CONGRESS_REF },
  ];
  it("lists events in date order and marks those inside the highlighted range in words", async () => {
    const { container } = renderWith(<Timeline events={events} highlightRange={{ from: "2025-04-01", to: "2025-06-30" }} />);
    const items = screen.getAllByRole("listitem");
    expect(items.map((li) => within(li).getByText(/^\d{4}-/).textContent)).toEqual(["2025-03-04", "2025-04-09", "2025-06-18"]);
    expect(screen.getAllByText("In highlighted range")).toHaveLength(2);
    await expectNoAxeViolations(container);
  });
  it("says no records found for no events", () => {
    const { container } = renderWith(<Timeline events={[]} />);
    expect(container.textContent).toContain("No records found");
  });
});

describe("FilingCard", () => {
  it("shows each labelled part, its plain-words explanation, and the filing link", async () => {
    const { container } = renderWith(
      <FilingCard filingRef={LDA_REF} parts={[{ label: "Income", value: "$120,000", explain: "Paid to the firm by this client, whole filing, all issues" }, { label: "Period", value: "Q1 2025" }]} />,
    );
    expect(screen.getByText("Income")).toBeTruthy();
    expect(screen.getByText("Paid to the firm by this client, whole filing, all issues")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe(LDA_URL);
    await expectNoAxeViolations(container);
  });
});

describe("CareerLine", () => {
  it("lists posts in order, with the dates as filed and a gap left as a gap", async () => {
    const { container } = renderWith(
      <CareerLine posts={[{ title: "Registered lobbyist", employer: "DLA PIPER LLP (US)", from: "2021", sourceRef: LDA_REF }, { title: "Staff post", employer: "Senate Commerce Committee", from: "2015", to: "2019", sourceRef: LDA_REF_2 }]} />,
    );
    const items = screen.getAllByRole("listitem");
    expect(items[0]?.textContent).toContain("Staff post");
    expect(items[0]?.textContent).toContain("2015 to 2019");
    expect(items[1]?.textContent).toContain("2021 to no end date filed");
    await expectNoAxeViolations(container);
  });
});

describe("PeerComparison", () => {
  it("shows the subject beside its peers with the measure named and every value as text", async () => {
    const { container } = renderWith(
      <PeerComparison subject={{ label: "FANUC AMERICA CORPORATION", value: 320000, sourceRef: LDA_REF }} peers={[{ label: "PATH ROBOTICS", value: 210000, sourceRef: LDA_REF_2 }]} measure="Lobbying income, whole filings, 2025" unit="USD" />,
    );
    expect(screen.getByText("Lobbying income, whole filings, 2025")).toBeTruthy();
    expect(screen.getByText("$320,000")).toBeTruthy();
    expect(screen.getByText("$210,000")).toBeTruthy();
    await expectNoAxeViolations(container);
  });
});
