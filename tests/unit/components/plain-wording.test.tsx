// @vitest-environment jsdom
// Task 31: Everyone's plain words in the panel and on the map; with plain off (Reporter, or "Show official wording") the
// components draw exactly the text they were given.
import { cleanup, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Bars } from "@/components/evidence/Bars";
import { Ledger } from "@/components/evidence/Ledger";
import { StatTile } from "@/components/evidence/StatTile";
import { Timeline } from "@/components/evidence/Timeline";
import { Legend } from "@/components/map/Legend";
import { LinkReceipt } from "@/components/map/LinkReceipt";
import { Panel, Section } from "@/components/workspace/Panel";
import { WordingProvider } from "@/lib/plain/wording-context";
import { LDA_REF, renderWith, row } from "./evidence/helpers";

afterEach(cleanup);

const plain = (ui: ReactElement, bill = false) => renderWith(<WordingProvider value={{ plain: true, bill }}>{ui}</WordingProvider>);

describe("Everyone's wording in the panel", () => {
  it("a stat tile, its sub-line and its source chip", () => {
    plain(<StatTile value={150000} unit="USD" label="Reported income and expenses" sub="1 report, whole filing, all issues" sourceRef={LDA_REF} />);
    expect(screen.getByText("Reported: paid to lobbying firms, or spent on its own lobbying")).toBeTruthy();
    expect(screen.getByText("1 report, for all their lobbying that quarter")).toBeTruthy();
    expect(screen.getByRole("link", { name: /See the government form/ })).toBeTruthy();
  });

  it("the same tile with plain off is the official wording, unchanged", () => {
    renderWith(<StatTile value={150000} unit="USD" label="Reported income and expenses" sub="1 report, whole filing, all issues" sourceRef={LDA_REF} />);
    expect(screen.getByText("Reported income and expenses")).toBeTruthy();
    expect(screen.getByText("LDA · 0200656a")).toBeTruthy();
    expect(screen.queryByText(/See the government form/)).toBeNull();
  });

  it("the panel tag and a section, bars by quarter, a timeline, a ledger", () => {
    plain(
      <Panel title="ANTHROPIC" tag="Organization">
        <Section title="Reported dollars by quarter" subtitle="Each quarter's reports added up; an amendment replaces the report it corrects.">
          <Bars measure="reported income or expenses, whole filing, all issues" unit="USD" bars={[{ label: "Q3 2026", value: 150000, sourceRefs: [LDA_REF] }]} />
          <Timeline events={[{ date: "2026-10-20", label: "Q3 2026 report: ANTHROPIC, filed by CONTINENTAL STRATEGY", kind: "filing", sourceRef: LDA_REF }]} />
          <Ledger rows={[row({ amountLabel: "income, whole filing, all issues", badges: ["Q3 2026", "Amendment"] })]} />
        </Section>
      </Panel>,
    );
    expect(screen.getByText("Company or group")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Reported pay, three months at a time" })).toBeTruthy();
    expect(screen.getByText(/a corrected form replaces the one it fixes/)).toBeTruthy();
    expect(screen.getAllByText("July–September 2026")).toHaveLength(2); // the bar and the ledger badge
    expect(screen.getByText("July–September 2026 report: ANTHROPIC, filed by CONTINENTAL STRATEGY")).toBeTruthy();
    expect(screen.getByText("paid to the firm, for all their lobbying that quarter")).toBeTruthy();
    expect(screen.getByText("Correction")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Q3 2026|whole filing|LDA · /);
  });

  it("a model-written section title and a party name in a bar keep their words (review I5)", () => {
    plain(
      <Section title="Forms that name H.J.Res. 7, a proposed constitutional amendment">
        <Bars measure="filings" unit="filings" bars={[{ label: "Clients for Fair income", value: 3, sourceRefs: [LDA_REF] }, { label: "Q3 2026", value: 1, sourceRefs: [LDA_REF] }]} />
      </Section>,
    );
    expect(screen.getByRole("heading", { name: "Forms that name H.J.Res. 7, a proposed constitutional amendment" })).toBeTruthy();
    expect(screen.getByText("Clients for Fair income")).toBeTruthy();
    expect(screen.getByText("July–September 2026")).toBeTruthy();
  });

  it("a figure's list of sources counts forms", () => {
    plain(<StatTile value={2} unit="filings" label="Filings in these records" sourceRefs={[LDA_REF, "lda:00378105-c9a7-4056-9518-092b71a301a1"]} />);
    expect(screen.getByText("2 forms")).toBeTruthy();
  });

  it('on a bill the amount note says "not just this bill"', () => {
    plain(<StatTile value={4} unit="filings" label="Filings in these records" sub="whole filing, all issues" />, true);
    expect(screen.getByText("for all their lobbying that quarter, not just this bill")).toBeTruthy();
    expect(screen.getByText("Government forms in these records")).toBeTruthy();
    expect(screen.getByText("forms")).toBeTruthy();
  });
});

describe("Everyone's wording on the map", () => {
  it("the legend in plain words", () => {
    plain(<Legend />);
    const text = screen.getByRole("group", { name: "Legend" }).textContent ?? "";
    expect(text).toContain("Solid line: one government form backs it");
    expect(text).toContain("Dollars on a box: only the forms drawn, for all their lobbying in those quarters");
    expect(text).not.toMatch(/whole filings|lobbies for|lobbied for/);
  });

  it("a line's receipt in plain words", () => {
    const link = { id: "l1", from: "registrant:1", to: "client:2", relationship: "hired", tier: "ground_truth", recordRef: LDA_REF, filedClientName: "Anthropic", filedFirmName: "Continental Strategy", filedType: "Q3", filedPeriod: "Q3 2026", filedDate: "2026-10-20", filedUsd: 150000, filedKind: "income" } as never;
    plain(<LinkReceipt id="r" link={link} url="https://lda.gov/x" status={null} />);
    const card = screen.getByRole("group", { name: "Filing receipt" }).textContent ?? "";
    expect(card).toContain("Who hired them: Anthropic");
    expect(card).toContain("Lobbying firm: Continental Strategy");
    expect(card).toContain("July–September 2026, posted Oct 20, 2026");
    expect(card).toContain("$150,000 paid to the firm, for all their lobbying that quarter");
    expect(screen.getByRole("link", { name: "Open the government form" })).toBeTruthy();
  });

  it("an in-house line's receipt says who filed it and for whom, never 'who hired them' (review I2)", () => {
    const link = { id: "l2", from: "registrant:9", to: "bill:s1367-119", relationship: "lobbied_on", tier: "ground_truth", recordRef: LDA_REF, selfFiled: true, filedClientName: "GOOGLE LLC", filedFirmName: "GOOGLE LLC", filedType: "Q3", filedPeriod: "Q3 2026", filedUsd: 500000, filedKind: "expenses" } as never;
    plain(<LinkReceipt id="r" link={link} url="https://lda.gov/x" status={null} />);
    const card = screen.getByRole("group", { name: "Filing receipt" }).textContent ?? "";
    expect(card).toContain("Filed by: GOOGLE LLC");
    expect(card).toContain("For: GOOGLE LLC");
    expect(card).toContain("$500,000 spent on its own lobbying");
    expect(card).not.toMatch(/Who hired them|Lobbying firm|Client:|Firm:/);
  });

  it("an affiliate's expense line names the filer and the client, and is not 'its own lobbying' (review I2)", () => {
    const link = { id: "l3", from: "registrant:50", to: "client:51", relationship: "hired", tier: "ground_truth", recordRef: LDA_REF, selfFiled: false, filedClientName: "Northwind Holdings", filedFirmName: "Northwind Government Affairs", filedType: "Q3", filedPeriod: "Q3 2026", filedUsd: 300000, filedKind: "expenses" } as never;
    plain(<LinkReceipt id="r" link={link} url="https://lda.gov/x" status={null} />);
    const card = screen.getByRole("group", { name: "Filing receipt" }).textContent ?? "";
    expect(card).toContain("Filed by: Northwind Government Affairs");
    expect(card).toContain("For: Northwind Holdings");
    expect(card).toContain("$300,000 spent on lobbying, as the filer reported it");
    expect(card).not.toMatch(/Who hired them|Lobbying firm|its own lobbying/);
    cleanup();
    renderWith(<LinkReceipt id="r" link={link} url="https://lda.gov/x" status={null} />);
    expect(screen.getByRole("group", { name: "Filing receipt" }).textContent).toContain("$300,000 expenses, reported by the filer, whole filing, all issues");
  });

  it("with plain off the legend and receipt are unchanged", () => {
    renderWith(<Legend />);
    expect(screen.getByText("Solid line: one filed record")).toBeTruthy();
  });
});
