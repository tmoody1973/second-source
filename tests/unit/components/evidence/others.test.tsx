// @vitest-environment jsdom
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Bars } from "@/components/evidence/Bars";
import { CareerLine } from "@/components/evidence/CareerLine";
import { Ledger } from "@/components/evidence/Ledger";
import { Section } from "@/components/workspace/Panel";
import { FilingCard } from "@/components/evidence/FilingCard";
import { PeerComparison } from "@/components/evidence/PeerComparison";
import { StatTile } from "@/components/evidence/StatTile";
import { WordingProvider } from "@/lib/plain/wording-context";
import { Timeline } from "@/components/evidence/Timeline";
import { CONGRESS_REF, FEC_REF, LDA_REF, LDA_REF_2, LDA_URL, expectNoAxeViolations, renderWith, row } from "./helpers";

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

describe("computed figures (decision 021)", () => {
  it("a StatTile counted from many filings writes dollars out, says what it covers, and opens to every filing", async () => {
    const { container } = renderWith(<StatTile value={2220000} unit="USD" label="Reported income and expenses" sub="56 reports, whole filing, all issues" sourceRefs={[LDA_REF, LDA_REF_2]} />);
    // T30a: a million or more is shown short, with the exact figure on hover and in the text a screen reader reads
    const fig = container.querySelector("[data-figure]") as HTMLElement;
    expect(fig.getAttribute("title")).toBe("$2,220,000");
    expect(within(fig).getByText("$2.2M").getAttribute("aria-hidden")).toBe("true");
    expect(within(fig).getByText("$2,220,000").className).toContain("sr-only");
    expect(screen.queryByText("USD")).toBeNull();
    expect(screen.getByText("56 reports, whole filing, all issues")).toBeTruthy();
    expect(screen.getByText("2 filings").tagName).toBe("SUMMARY");
    expect(screen.getAllByRole("link", { hidden: true })).toHaveLength(2);
    await expectNoAxeViolations(container);
  });

  it("Bars write every figure as text, the first bar in bone, and keep each bar's records", async () => {
    const { container } = renderWith(<Bars measure="reported income, whole filings, all issues" unit="USD" bars={[{ label: "BEER INSTITUTE", value: 120000, sourceRefs: [LDA_REF], note: "3 filings" }, { label: "COMCAST", value: 60000, sourceRefs: [LDA_REF_2, FEC_REF] }]} />);
    expect(screen.getByText("$120,000")).toBeTruthy();
    expect(screen.getByText("$60,000")).toBeTruthy();
    expect(screen.getByText("3 filings")).toBeTruthy();
    expect(container.querySelector("figcaption")?.textContent).toBe("reported income, whole filings, all issues");
    expect(container.querySelector('[style*="width: 50%"]')).not.toBeNull();
    await expectNoAxeViolations(container);
  });

  it("Bars with nothing say no records found", () => {
    expect(renderWith(<Bars measure="m" unit="USD" bars={[]} />).container.textContent).toContain("No records found");
  });

  it("a Ledger fits the side panel: two columns, the filing's parties stacked and named, the amount with its source (Task 22 fix 4)", () => {
    renderWith(<Ledger rows={[row({ from: "RADIUS ADVOCACY, LLC", to: "HEALTHCARE DISTRIBUTION ALLIANCE", badges: ["Q2 2026", "Report"] })]} />);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Filing", "Amount"]);
    const filing = screen.getAllByRole("cell")[0] as HTMLElement;
    expect(within(filing).getByText("RADIUS ADVOCACY, LLC").closest("p")?.textContent).toBe("From RADIUS ADVOCACY, LLC");
    expect(within(filing).getByText("HEALTHCARE DISTRIBUTION ALLIANCE").closest("p")?.textContent).toBe("To HEALTHCARE DISTRIBUTION ALLIANCE");
    expect(within(screen.getAllByRole("cell")[1] as HTMLElement).getByRole("link")).toBeTruthy();
  });

  it("a Ledger row shows what the filing says it is as badges", () => {
    renderWith(<Ledger rows={[row({ badges: ["Q1 2026", "Amendment"] })]} />);
    expect(screen.getByText("Q1 2026")).toBeTruthy();
    expect(screen.getByText("Amendment")).toBeTruthy();
  });

  it("a Section is a named region with its heading and one line on what it shows", async () => {
    const { container } = renderWith(<Section title="Figures" subtitle="Counted by the app" columns={2}><p>a</p><p>b</p></Section>);
    expect(screen.getByRole("region", { name: "Figures" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Figures" })).toBeTruthy();
    expect(screen.getByText("Counted by the app")).toBeTruthy();
    expect(container.querySelector(".grid-cols-2")).not.toBeNull();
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

  it("is headed by the filing in words; 'One filing, in parts' is its accessible name, not a visible heading", () => {
    renderWith(<FilingCard title="Q1 2026 registration: FANUC AMERICA CORPORATION" filingRef={LDA_REF} parts={[{ label: "Posted", value: "2026-01-15" }]} />);
    expect(screen.getByRole("heading").textContent).toBe("Q1 2026 registration: FANUC AMERICA CORPORATION");
    expect(screen.getByRole("region", { name: "One filing, in parts: Q1 2026 registration: FANUC AMERICA CORPORATION" })).toBeTruthy();
    expect(screen.queryByText("One filing, in parts")).toBeNull();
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

describe("StatTile figures (T30a)", () => {
  it("under a million is written out; a date in Everyone's words never wraps", () => {
    const { container } = renderWith(<StatTile value={60000} unit="USD" label="Reported" />);
    expect((container.querySelector("[data-figure]") as HTMLElement).textContent).toBe("$60,000");
    cleanup();
    const d = renderWith(<WordingProvider value={{ plain: true, bill: false }}><StatTile value="2026-10-20" unit="" label="Latest filing posted" /></WordingProvider>);
    const fig = d.container.querySelector("[data-figure]") as HTMLElement;
    expect(fig.textContent).toBe("Oct 20, 2026");
    expect(fig.className).toContain("whitespace-nowrap");
  });
});

describe("StatTile figures fit their tile (Task 30b, a)", () => {
  it("the tile is a size container and the figure is sized to it, never past its own size", () => {
    const { container } = renderWith(<StatTile value="2026-10-20" unit="" label="Newest form posted" />);
    const tile = container.firstElementChild as HTMLElement;
    expect(tile.className).toContain("@container");
    const fig = container.querySelector("[data-figure]") as HTMLElement;
    expect(fig.style.fontSize).toBe("min(1.25rem, 11cqi)");
    expect(fig.className).toContain("whitespace-nowrap"); // a date shrinks to fit, it never breaks mid-date
  });

  it("a long figure that is not a date may wrap at its spaces rather than run out of the tile", () => {
    const { container } = renderWith(<StatTile value="Q1 2025 to Q3 2026, every quarter" unit="" label="Quarters" />);
    const fig = container.querySelector("[data-figure]") as HTMLElement;
    expect(fig.className).not.toContain("whitespace-nowrap");
    expect(fig.className).toContain("break-words");
  });

  it("a short dollar figure keeps the exact one on hover and for a screen reader", () => {
    const { container } = renderWith(<StatTile value={16950000} unit="USD" label="Reported" />);
    const fig = container.querySelector("[data-figure]") as HTMLElement;
    expect(fig.getAttribute("title")).toBe("$16,950,000");
    expect(within(fig).getByText("$16,950,000").className).toContain("sr-only");
    expect(fig.style.fontSize).toBe("min(1.25rem, 11cqi)");
  });
});

