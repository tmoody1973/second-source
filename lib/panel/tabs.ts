// Task 23: the side panel's tabs. Each child of the Panel goes to a tab by the statement that wrote it (lib/panel/statements.ts
// names the server's sections), or by its component; only tabs with content exist, in one fixed order. Pure.
import type { ElementNode } from "@openuidev/lang-core";

export type TabKey = "overview" | "parties" | "timeline" | "leads" | "outside" | "sources";
export type PanelChild = ElementNode | null | undefined;
export type PanelTab = { readonly key: TabKey; /** Indexes into the Panel's children, in their order. */ readonly items: readonly number[]; readonly count?: number };

const ORDER: readonly TabKey[] = ["overview", "parties", "timeline", "leads", "outside", "sources"];
const BY_STATEMENT: Readonly<Record<string, TabKey>> = {
  bill_card: "overview",
  summary: "overview",
  bill_line: "overview",
  sec_career: "overview",
  sec_figures: "overview",
  sec_parties: "parties",
  sec_who: "parties",
  sec_quarters: "timeline",
  sec_reports: "timeline",
  sec_filings: "timeline",
  sources: "sources",
};
const LEADS = new Set(["LeadCard", "CheckSteps"]);

const isElement = (c: unknown): c is ElementNode => typeof c === "object" && c !== null && (c as ElementNode).type === "element";
const childrenOf = (c: ElementNode): ElementNode[] => (Array.isArray(c.props.children) ? c.props.children.filter(isElement) : []);
const leadCards = (c: ElementNode): number => (c.typeName === "LeadCard" ? 1 : c.typeName === "Section" ? childrenOf(c).reduce((n, x) => n + leadCards(x), 0) : 0);

function tabOf(c: ElementNode): TabKey {
  const byName = c.statementId ? BY_STATEMENT[c.statementId] : undefined;
  if (byName) return byName;
  if (LEADS.has(c.typeName)) return "leads";
  if (c.typeName === "FilingCard") return "sources";
  if (c.typeName === "Section") {
    const kids = childrenOf(c);
    if (kids.length > 0 && kids.every((k) => LEADS.has(k.typeName))) return "leads";
    if (typeof c.props.title === "string" && /^sources$/i.test(c.props.title.trim())) return "sources";
  }
  return "overview";
}

export function groupTabs(children: readonly PanelChild[], o: { outside?: boolean } = {}): PanelTab[] {
  const items = new Map<TabKey, number[]>();
  children.forEach((c, i) => {
    if (!isElement(c)) return; // a statement the dials set to null, or one not written yet
    const k = tabOf(c);
    items.set(k, [...(items.get(k) ?? []), i]);
  });
  if (o.outside) items.set("outside", []);
  return ORDER.flatMap((key): PanelTab[] => {
    const its = items.get(key);
    if (!its) return [];
    if (key !== "leads") return [{ key, items: its }];
    return [{ key, items: its, count: its.reduce((n, i) => n + leadCards(children[i] as ElementNode), 0) }];
  });
}

/** The tab's name, the reporter's or Everyone's. `tag`: the Panel's tag, the node kind in words; `count`: the Leads tab's cards. */
export function tabLabel(key: TabKey, o: { plain: boolean; tag?: string; count?: number }): string {
  const p = o.plain;
  switch (key) {
    case "overview":
      return "Overview";
    case "parties":
      if (o.tag === "Organization") return p ? "Lobbying firms" : "Firms";
      if (o.tag === "Bill") return p ? "Organizations" : "Clients";
      return p ? "Who hired them" : "Clients";
    case "timeline":
      return p ? "By date" : "Timeline";
    case "leads":
      return `${p ? "Worth a closer look" : "Leads"} (${o.count ?? 0})`;
    case "outside":
      return p ? "Outside the forms" : "Outside the filings";
    case "sources":
      return p ? "The forms" : "Sources";
  }
}
