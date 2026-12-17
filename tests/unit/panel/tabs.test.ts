// Task 23: the panel's children sort into tabs by the statement that wrote them. Only tabs with content exist.
import { describe, expect, it } from "vitest";
import { groupTabs, tabLabel, type PanelChild } from "@/lib/panel/tabs";

const el = (statementId: string | undefined, typeName: string, props: Record<string, unknown> = {}): PanelChild => ({ type: "element", statementId, typeName, props, partial: false });
const lead = (id: string) => el(id, "LeadCard");

describe("groupTabs", () => {
  it("puts each server section in its tab, the model's leads in Leads and its Sources section in Sources", () => {
    const tabs = groupTabs([
      el("summary", "TextBlock"),
      el("sec_figures", "Section"),
      lead("lead_1"),
      lead("lead_2"),
      el("sec_parties", "Section"),
      el("sec_quarters", "Section"),
      el("sec_reports", "Section"),
      el("sec_filings", "Section"),
      el("sources", "Section", { title: "Sources", children: [el(undefined, "FilingCard")] }),
    ]);
    expect(tabs.map((t) => [t.key, t.items])).toEqual([
      ["overview", [0, 1]],
      ["parties", [4]],
      ["timeline", [5, 6, 7]],
      ["leads", [2, 3]],
      ["sources", [8]],
    ]);
    expect(tabs.find((t) => t.key === "leads")?.count).toBe(2);
  });

  it("a Section of LeadCards is a Leads tab, counted by its cards", () => {
    const tabs = groupTabs([el("sec_figures", "Section"), el("sec_leads", "Section", { title: "Leads", children: [lead("a"), lead("b"), lead("c")] })]);
    expect(tabs.find((t) => t.key === "leads")).toMatchObject({ items: [1], count: 3 });
  });

  it("anything else the model wrote stays in Overview; a loose FilingCard or CheckSteps goes with its kind", () => {
    const tabs = groupTabs([el("note", "TextBlock"), el("card_1", "FilingCard"), el("checks", "CheckSteps")]);
    expect(tabs.map((t) => [t.key, t.items])).toEqual([["overview", [0]], ["leads", [2]], ["sources", [1]]]);
  });

  it("a statement set to null by the dials, or never written, makes no tab", () => {
    expect(groupTabs([el("sec_figures", "Section"), null, undefined]).map((t) => t.key)).toEqual(["overview"]);
  });

  it("the outside-the-filings tab exists only when the page has something to put in it", () => {
    expect(groupTabs([el("sec_figures", "Section")], { outside: true }).map((t) => t.key)).toEqual(["overview", "outside"]);
    expect(groupTabs([el("sec_figures", "Section")], { outside: false }).map((t) => t.key)).toEqual(["overview"]);
  });

  it("a lead before the figures still leaves Overview first", () => {
    expect(groupTabs([lead("l"), el("sec_figures", "Section")]).map((t) => t.key)).toEqual(["overview", "leads"]);
  });
});

describe("tabLabel: both wordings", () => {
  it("the reporter's labels", () => {
    expect(tabLabel("overview", { plain: false, tag: "Lobbying firm" })).toBe("Overview");
    expect(tabLabel("parties", { plain: false, tag: "Lobbying firm" })).toBe("Clients");
    expect(tabLabel("parties", { plain: false, tag: "Organization" })).toBe("Firms");
    expect(tabLabel("timeline", { plain: false })).toBe("Timeline");
    expect(tabLabel("leads", { plain: false, count: 3 })).toBe("Leads (3)");
    expect(tabLabel("outside", { plain: false })).toBe("Outside the filings");
    expect(tabLabel("sources", { plain: false })).toBe("Sources");
  });

  it("Everyone's plain labels", () => {
    expect(tabLabel("parties", { plain: true, tag: "Lobbying firm" })).toBe("Who hired them");
    expect(tabLabel("parties", { plain: true, tag: "Organization" })).toBe("Lobbying firms");
    expect(tabLabel("parties", { plain: true, tag: "Bill" })).toBe("Organizations");
    expect(tabLabel("timeline", { plain: true })).toBe("By date");
    expect(tabLabel("leads", { plain: true, count: 1 })).toBe("Worth a closer look (1)");
    expect(tabLabel("outside", { plain: true })).toBe("Outside the forms");
    expect(tabLabel("sources", { plain: true })).toBe("The forms");
  });
});
