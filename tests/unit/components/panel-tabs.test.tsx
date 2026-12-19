// @vitest-environment jsdom
// Task 23: the Panel draws its children in tabs (Overview, Clients, Timeline, Leads (n), Outside the filings, Sources), only those
// with content, as a real tablist operable from the keyboard. Drawn through the OpenUI Renderer, as the workspace draws it.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Renderer } from "@openuidev/react-lang";
import { afterEach, describe, expect, it } from "vitest";
import { PanelChromeProvider } from "@/components/workspace/panel-chrome";
import { libraryFor } from "@/lib/openui/persons";
import { WordingProvider } from "@/lib/plain/wording-context";
import { RecordProvider } from "@/lib/records/record-context";
import { expectNoAxeViolations } from "./evidence/helpers";

afterEach(cleanup);

const FIRM = [
  'root = Panel("RADIUS ADVOCACY, LLC", [sec_figures, sec_parties, sec_reports, sources], "Lobbying firm")',
  'sec_figures = Section("Figures", "Counted by the app.", [t1])',
  't1 = TextBlock("Figures go here.")',
  'sec_parties = Section("Reported dollars by client", "Each bar.", [t2])',
  't2 = TextBlock("Clients go here.")',
  'sec_reports = Section("Reports with an amount", "One row per filing.", [t3])',
  't3 = TextBlock("Reports go here.")',
  'sources = Section("Sources", "The filings.", [t4])',
  't4 = TextBlock("Sources go here.")',
].join("\n");

const wrap = (program: string, o: { plain?: boolean; outside?: boolean; dials?: boolean } = {}) => {
  const ui = (p: string) => (
    <RecordProvider value={{ recordFor: () => null, onRetry: () => {} }}>
      <WordingProvider value={{ plain: o.plain ?? false, bill: false }}>
        <PanelChromeProvider value={{ dials: o.dials ? <p>Dials go here.</p> : null, outside: o.outside ? <p>Web results go here.</p> : null }}>
          <Renderer response={p} library={libraryFor("reporter")} />
        </PanelChromeProvider>
      </WordingProvider>
    </RecordProvider>
  );
  const r = render(ui(program));
  return { ...r, update: (p: string) => r.rerender(ui(p)) };
};

const tabNames = () => screen.getAllByRole("tab").map((t) => t.textContent);
const panelOf = (text: string) => screen.getByText(text).closest('[role="tabpanel"]') as HTMLElement;

describe("the panel's tabs", () => {
  it("only tabs with content exist, in order, Overview selected first", () => {
    wrap(FIRM);
    expect(screen.getByRole("tablist")).toBeTruthy();
    expect(tabNames()).toEqual(["Overview", "Clients", "Timeline", "Sources"]);
    expect(screen.getByRole("tab", { name: "Overview" }).getAttribute("aria-selected")).toBe("true");
    expect(panelOf("Figures go here.").hidden).toBe(false);
    expect(panelOf("Clients go here.").hidden).toBe(true);
  });

  it("a click shows that tab's panel, labelled by its tab", () => {
    wrap(FIRM);
    fireEvent.click(screen.getByRole("tab", { name: "Clients" }));
    const panel = panelOf("Clients go here.");
    expect(panel.hidden).toBe(false);
    expect(panelOf("Figures go here.").hidden).toBe(true);
    expect(panel.getAttribute("aria-labelledby")).toBe(screen.getByRole("tab", { name: "Clients" }).id);
  });

  it("arrow keys, Home and End move between tabs and select them; only the selected tab is in the Tab order", () => {
    wrap(FIRM);
    const overview = screen.getByRole("tab", { name: "Overview" });
    overview.focus();
    fireEvent.keyDown(overview, { key: "ArrowRight" });
    const clients = screen.getByRole("tab", { name: "Clients" });
    expect(document.activeElement).toBe(clients);
    expect(clients.getAttribute("aria-selected")).toBe("true");
    expect(overview.tabIndex).toBe(-1);
    expect(clients.tabIndex).toBe(0);
    fireEvent.keyDown(clients, { key: "End" });
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Sources" }));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" }); // wraps
    expect(document.activeElement).toBe(overview);
    fireEvent.keyDown(overview, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Sources" }));
    fireEvent.keyDown(document.activeElement as Element, { key: "Home" });
    expect(document.activeElement).toBe(overview);
  });

  it("the selected tab stays selected as more of the panel arrives, and falls back to Overview when its content goes", () => {
    const { update } = wrap(FIRM);
    fireEvent.click(screen.getByRole("tab", { name: "Clients" }));
    update(`${FIRM}\nt1 = TextBlock("Figures, counted again.")`);
    expect(screen.getByRole("tab", { name: "Clients" }).getAttribute("aria-selected")).toBe("true");
    update(`${FIRM}\nsec_parties = null`);
    expect(tabNames()).toEqual(["Overview", "Timeline", "Sources"]);
    expect(screen.getByRole("tab", { name: "Overview" }).getAttribute("aria-selected")).toBe("true");
  });

  it("Outside the filings is a tab when the page gives it content", () => {
    wrap(FIRM, { outside: true });
    expect(tabNames()).toEqual(["Overview", "Clients", "Timeline", "Outside the filings", "Sources"]);
    fireEvent.click(screen.getByRole("tab", { name: "Outside the filings" }));
    expect(panelOf("Web results go here.").hidden).toBe(false);
  });

  it("Everyone sees the plain names", () => {
    wrap(FIRM, { plain: true });
    expect(tabNames()).toEqual(["Overview", "Who hired them", "By date", "The forms"]);
  });

  it("one tab's worth of content: no tablist, the children as they are", () => {
    wrap('root = Panel("A", [t])\nt = TextBlock("Only words.")');
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByText("Only words.")).toBeTruthy();
  });

  it("a Section's stat grid goes four across when the panel is wide (the expanded view)", () => {
    const { container } = wrap('root = Panel("A", [s])\ns = Section("Figures", "x", [t1, t2], 2)\nt1 = TextBlock("a")\nt2 = TextBlock("b")');
    const grid = within(container).getByText("a").closest(".grid") as HTMLElement;
    expect(grid.className).toContain("grid-cols-2");
    expect(grid.className).toContain("@3xl:grid-cols-4");
    expect(container.querySelector("section")?.className).toContain("@container");
  });

  it("has no axe violations", async () => {
    const { container } = wrap(FIRM);
    await expectNoAxeViolations(container);
  });
});

describe("the bill card in the panel", () => {
  const BILL = [
    'root = Panel("S. 1367 (119th Congress)", [bill_card, sec_figures, sources], "Bill")',
    'bill_card = BillTimeline({label: "S. 1367", congress: 119, url: "https://www.congress.gov/bill/119th-congress/senate-bill/1367"}, "could_not_check", null, null, null, null, null, {quarters: [{label: "Q2 2026", count: 2}], noQuarter: 0, counted: 2, searched: ["S. 1367"]})',
    'sec_figures = Section("Figures", "Counted by the app.", [t1])',
    't1 = TextBlock("Figures go here.")',
    'sources = Section("Sources", "The filings.", [t4])',
    't4 = TextBlock("Sources go here.")',
  ].join("\n");

  it("draws through the Renderer at the top, above the dials and outside every tab", async () => {
    const { container } = wrap(BILL, { dials: true });
    const card = screen.getByRole("region", { name: /^Bill card: S\. 1367/ });
    const dials = screen.getByText("Dials go here.");
    expect(card.compareDocumentPosition(dials) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.closest('[role="tabpanel"]')).toBeNull();
    expect(tabNames()).toEqual(["Overview", "Sources"]);
    expect(within(card).getByRole("status").textContent).toMatch(/Congress\.gov did not answer/);
    await expectNoAxeViolations(container);
  });
});
