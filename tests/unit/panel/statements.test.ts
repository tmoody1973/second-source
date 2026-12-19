// The server-written figure statements (decision 021): they read cleanly against the panel library, carry the code-computed
// numbers, follow each node kind's recipe, and skip a part that has no data.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RecordRef } from "@/lib/domain";
import { replyErrors } from "@/lib/ask/validate";
import { factRows } from "@/lib/panel/rows";
import { panelFigures } from "@/lib/panel/statements";
import { vetPanelStatement } from "@/lib/ask/leads";
import { createParser } from "@openuidev/lang-core";
import { billCard } from "@/lib/bill/card";
import { libraryForCheck } from "@/lib/openui/prompt-library";
import type { Db } from "@/lib/db/client";
import type { SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";

const SEARCHED = ['"S. 1367"', '"S.1367"', '"S 1367"', '"NO FAKES Act"'];

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../fixtures/${p}`, import.meta.url), "utf8")) as LdaFiling[];
const rec = (f: LdaFiling): SourceRecord => ({ ref: `lda:${f.filing_uuid}` as RecordRef, source: "lda", nativeId: f.filing_uuid, url: "https://lda.gov/x", fetchedAt: "2026-12-14T00:00:00.000Z", payload: f });
const RADIUS = factRows(read("lda/radius-400599826.json").map(rec));
const CACHE = factRows(read("replies/record-cache.json").map(rec));

describe("panelFigures", () => {
  it("a firm: figures, clients, quarters, reports, then filings with no amount, all readable as one panel", () => {
    const f = panelFigures("registrant:400599826", RADIUS);
    expect(f).not.toBeNull();
    const fig = f as NonNullable<typeof f>;
    expect(fig.order).toEqual(["sec_figures", "sec_parties", "sec_quarters", "sec_reports", "sec_filings"]);
    expect(replyErrors("panel", "reporter", fig.text)).toEqual([]);
    expect(fig.text).toContain('root = Panel("RADIUS ADVOCACY, LLC", [sec_figures, sec_parties, sec_quarters, sec_reports, sec_filings], "Lobbying firm")');
    expect(fig.byName.get("fig_dollars")).toMatch(/^fig_dollars = StatTile\(2130000, "USD", "Reported income and expenses"/);
    expect(fig.byName.get("fig_dollars")).toContain("4 filings, in 2 sets, report the same amount for the same client and quarter; each counted once");
    expect(fig.byName.get("fig_clients")).toMatch(/^fig_clients = StatTile\(18, "clients"/);
    expect(fig.byName.has("root")).toBe(false); // the model's own root replaces the provisional one
    expect(fig.text.indexOf("fig_dollars =")).toBeLessThan(fig.text.indexOf("root ="));
  });

  it("registrations only: no dollar tile, no bars, no reports table, and the filings still listed", () => {
    const f = panelFigures("registrant:76855", CACHE.filter((r) => r.firm?.id === 76855));
    const fig = f as NonNullable<typeof f>;
    expect(fig.order).toEqual(["sec_figures", "sec_filings"]);
    expect(fig.byName.has("fig_dollars")).toBe(false);
    expect(replyErrors("panel", "reporter", fig.text)).toEqual([]);
  });

  it("a client keeps its 'on behalf of' amounts out of the total and flags them in the table", () => {
    const f = panelFigures("client:193416", RADIUS.filter((r) => r.client?.id === 193416));
    const fig = f as NonNullable<typeof f>;
    expect(fig.byName.has("fig_dollars")).toBe(false);
    expect(fig.byName.get("ledger_reports")).toContain("onBehalfOf: true");
    expect(fig.text).toContain('"Organization")');
    expect(replyErrors("panel", "reporter", fig.text)).toEqual([]);
  });

  it("a bill: filings, clients and firms, who lobbied on it, and the filings that name it; no dollar headline", () => {
    const f = panelFigures("bill:s1367-119", RADIUS.slice(0, 5));
    const fig = f as NonNullable<typeof f>;
    expect(fig.order).toEqual(["sec_figures", "sec_who", "sec_filings"]);
    expect(fig.byName.has("fig_dollars")).toBe(false);
    expect(fig.text).toContain('root = Panel("S. 1367 (119th Congress)"');
    expect(replyErrors("panel", "reporter", fig.text)).toEqual([]);
  });

  it("one repeated pair says so in the ruling's words, and the later filing carries a badge in the table", () => {
    const pair = RADIUS.filter((r) => r.client?.id === 193425);
    const fig = panelFigures("client:193425", pair) as NonNullable<ReturnType<typeof panelFigures>>;
    expect(fig.byName.get("fig_dollars")).toContain("2 filings report the same amount for the same client and quarter; counted once");
    const ledger = fig.byName.get("ledger_reports") as string;
    expect(ledger.match(/Same amount as another filing/g)).toHaveLength(1);
    expect(ledger.indexOf("Same amount as another filing")).toBeGreaterThan(ledger.indexOf("lda:c38d254f")); // the row not counted
  });

  it("a lobbyist opens with the career line and lists clients, with no dollar figure under a person's name (Task 22 fix 2)", () => {
    const id = RADIUS.flatMap((r) => r.lobbyists)[0]?.id as number;
    const fig = panelFigures(`lobbyist:${id}`, RADIUS.filter((r) => r.lobbyists.some((l) => l.id === id))) as NonNullable<ReturnType<typeof panelFigures>>;
    expect(fig.order).toEqual(["sec_career", "sec_figures", "sec_who", "sec_filings"]);
    expect(fig.text).not.toMatch(/USD|amountUsd/);
    expect(fig.byName.get("sec_who")).toContain("Clients on these filings");
    expect(fig.byName.get("career")).toContain("RADIUS ADVOCACY, LLC");
    expect(replyErrors("panel", "reporter", fig.text)).toEqual([]);
  });

  it("says when the figures cover only the most recent 40", () => {
    const fig = panelFigures("registrant:400599826", RADIUS.slice(0, 40), { shown: 40, total: 59 }) as NonNullable<ReturnType<typeof panelFigures>>;
    expect(fig.byName.get("sec_figures")).toContain("the 40 most recent of 59 filings on record");
  });

  it("no recipe and no rows: nothing", () => {
    expect(panelFigures("member:A000001", RADIUS)).toBeNull();
    expect(panelFigures("registrant:1", [])).toBeNull();
  });
});

describe("panelFigures for Everyone (Task 31)", () => {
  const S1367 = { congress: 119, type: "S", number: "1367", title: "NO FAKES Act of 2025", latestAction: { actionDate: "2025-04-09", text: "Read twice and referred to the Committee on the Judiciary." }, actions: [] };

  it("opens with the code-written summary, before every figure", () => {
    const fig = panelFigures("registrant:400599826", RADIUS, null, { plain: true }) as NonNullable<ReturnType<typeof panelFigures>>;
    expect(fig.order[0]).toBe("summary");
    expect(fig.byName.get("summary")).toMatch(/^summary = TextBlock\("RADIUS ADVOCACY, LLC, a lobbying firm, reported being paid \$2,130,000 by \d+ clients for lobbying from /);
    expect(fig.text.indexOf("summary =")).toBeLessThan(fig.text.indexOf("fig_filings ="));
    expect(fig.text).toMatch(/root = Panel\("RADIUS ADVOCACY, LLC", \[summary, sec_figures,/);
    expect(replyErrors("panel", "everyone", fig.text)).toEqual([]);
  });

  it("a bill adds its line from the Congress.gov record, second, and no dollars in either", () => {
    const fig = panelFigures("bill:s1367-119", RADIUS.slice(0, 5), null, { plain: true, bill: S1367, today: "2026-12-17" }) as NonNullable<ReturnType<typeof panelFigures>>;
    expect(fig.order.slice(0, 2)).toEqual(["summary", "bill_line"]);
    expect(fig.byName.get("bill_line")).toBe('bill_line = TextBlock("S. 1367 is a bill in the 119th Congress titled \\"NO FAKES Act of 2025\\". A proposed law. Not passed yet.")\n');
    expect(fig.byName.get("summary")).not.toMatch(/\$/);
    expect(fig.byName.get("summary")).toMatch(/lobbied on S\. 1367/);
  });

  it("a bill with no Congress.gov record gets no bill line; the reporter gets neither statement", () => {
    expect(panelFigures("bill:s1367-119", RADIUS.slice(0, 5), null, { plain: true, bill: null })?.order).not.toContain("bill_line");
    const r = panelFigures("bill:s1367-119", RADIUS.slice(0, 5)) as NonNullable<ReturnType<typeof panelFigures>>;
    expect(r.order).not.toContain("summary");
    expect(r.order).not.toContain("bill_line");
  });
});

describe("the bill card statement", () => {
  const CARD = billCard({ nodeId: "bill:s1367-119", result: { status: "could_not_check" }, lobbying: { status: "ok", rows: RADIUS.slice(0, 5), searched: SEARCHED }, today: "2026-12-17" });

  it("comes first, as BillTimeline with every prop in the schema's order, and replaces the bill line; both wordings", () => {
    for (const plain of [undefined, { plain: true, bill: { congress: 119, type: "S", number: "1367", title: "NO FAKES Act of 2025", latestAction: null, actions: [] }, today: "2026-12-17" }]) {
      const fig = panelFigures("bill:s1367-119", RADIUS.slice(0, 5), null, plain, CARD) as NonNullable<ReturnType<typeof panelFigures>>;
      expect(fig.order[0]).toBe("bill_card");
      expect(fig.order).not.toContain("bill_line");
      expect(fig.byName.get("bill_card")).toMatch(/^bill_card = BillTimeline\(\{label: "S\. 1367", congress: 119, url: "https:\/\/www\.congress\.gov\/bill\/119th-congress\/senate-bill\/1367"\}, "could_not_check", null, null, null, null, null, \{quarters: /);
      expect(replyErrors("panel", plain ? "everyone" : "reporter", fig.text)).toEqual([]);
    }
  });

  it("reads back to the same props through the library", () => {
    const fig = panelFigures("bill:s1367-119", RADIUS.slice(0, 5), null, undefined, CARD) as NonNullable<ReturnType<typeof panelFigures>>;
    const parsed = createParser(libraryForCheck("reporter", "panel").toJSONSchema(), "Panel").parse(fig.text);
    expect(parsed.meta.errors.filter((e) => e.severity !== "warning")).toEqual([]);
    expect(JSON.stringify(parsed)).toContain('"BillTimeline"');
  });

  it("writes each member card as a MemberProfile inside the card, readable by the library, and keeps them out of the model's copy", () => {
    const coons = { bioguideId: "C001088", name: "Sen. Christopher A. Coons", lastName: "Coons", party: "D", state: "DE", chamber: "Senate", role: { kind: "sponsor", date: "2025-04-09" }, bill: { label: "S. 1367", congress: 119, node: "bill:s1367-119" } };
    const fig = panelFigures("bill:s1367-119", RADIUS.slice(0, 5), null, undefined, { ...CARD, members: [coons] }) as NonNullable<ReturnType<typeof panelFigures>>;
    const line = fig.byName.get("bill_card")!;
    expect(line).toContain('[MemberProfile("C001088", "Sen. Christopher A. Coons", "Coons", "D", "DE", null, "Senate", {kind: "sponsor", date: "2025-04-09"}, {label: "S. 1367", congress: 119, node: "bill:s1367-119"})]');
    const parsed = createParser(libraryForCheck("reporter", "panel").toJSONSchema(), "Panel").parse(fig.text);
    expect(parsed.meta.errors.filter((e) => e.severity !== "warning")).toEqual([]);
    expect(JSON.stringify(parsed)).toContain('"typeName":"MemberProfile"');
    expect(fig.modelText).not.toContain("MemberProfile");
    expect(fig.modelText).toContain("bill_card = BillTimeline(");
    expect(fig.text).toContain("MemberProfile(");
  });

  it("not on a node that is not a bill", () => {
    expect(panelFigures("registrant:400599826", RADIUS, null, undefined, CARD)?.order).not.toContain("bill_card");
  });
});

describe("the model's root keeps the summary first (Task 31)", () => {
  const db = {} as Db;
  const figures = new Map([["summary", 'summary = TextBlock("x")\n'], ["bill_line", 'bill_line = TextBlock("y")\n'], ["sec_figures", "sec_figures = Section(\"F\", \"\", [])\n"]]);

  it("a root that leaves the summary out or moves it gets it back at the top, the rest in the model's order", async () => {
    const e = await vetPanelStatement(db, 'root = Panel("T", [sec_figures, extra, bill_line], "Bill")', new Set(), figures);
    expect(e).toEqual({ type: "statements", target: "panel", text: 'root = Panel("T", [summary, bill_line, sec_figures, extra], "Bill")\n' });
  });

  it("a root already in order passes as written; without a summary nothing changes", async () => {
    const ok = 'root = Panel("T", [summary, bill_line, sec_figures])';
    expect(await vetPanelStatement(db, ok, new Set(), figures)).toEqual({ type: "statements", target: "panel", text: ok });
    const plain = 'root = Panel("T", [sec_figures])';
    expect(await vetPanelStatement(db, plain, new Set(), new Map([["sec_figures", "x\n"]]))).toEqual({ type: "statements", target: "panel", text: plain });
  });

  it("an inline component in the root's list survives the rewrite", async () => {
    const e = await vetPanelStatement(db, 'root = Panel("T", [TextBlock("Short note."), sec_figures])', new Set(), figures);
    expect(e).toMatchObject({ text: 'root = Panel("T", [summary, bill_line, TextBlock("Short note."), sec_figures])\n' });
  });

  it("the bill card goes first of all, before the summary", async () => {
    const withCard = new Map([["bill_card", "bill_card = BillTimeline({})\n"], ...figures]);
    const e = await vetPanelStatement(db, 'root = Panel("T", [sec_figures, summary], "Bill")', new Set(), withCard);
    expect(e).toMatchObject({ text: 'root = Panel("T", [bill_card, summary, bill_line, sec_figures], "Bill")\n' });
  });

  it("a BillTimeline the model writes is dropped, with or without the server's figures; the server's own passes", async () => {
    const mine = 'card = BillTimeline({label: "S. 1", congress: 119, url: "https://www.congress.gov/x"}, "ok")';
    expect(await vetPanelStatement(db, mine, new Set())).toEqual({ type: "statement_dropped", name: "card", reason: "model_wrote_figure", component: "BillTimeline" });
    expect(await vetPanelStatement(db, `x = Section("S", "", [${mine.slice(7)}])`, new Set(), figures)).toMatchObject({ type: "statement_dropped", component: "BillTimeline" });
    const member = 'm = MemberProfile("C001088", "Sen. X", null, "D", "DE")';
    expect(await vetPanelStatement(db, member, new Set())).toMatchObject({ type: "statement_dropped", component: "MemberProfile" });
    const server = "bill_card = BillTimeline({})\n";
    expect(await vetPanelStatement(db, "bill_card = BillTimeline({})", new Set(), new Map([["bill_card", server]]))).toEqual({ type: "statements", target: "panel", text: server });
  });
});

// Rule 4 (T30a): a model heading said "Organizations that lobbied for themselves". It meant in-house filers, but "lobbied for"
// is the wording rule 4 rules out. The server writes it as "in-house" before it reaches the screen.
describe("records-and-dates wording in what the model writes (rule 4)", () => {
  const db = {} as Db;
  it("'lobbied for themselves' and its forms become 'in-house'", async () => {
    const e = await vetPanelStatement(db, 'sec = Section("Organizations that lobbied for themselves", "Each one lobbying for itself", [])', new Set());
    expect(e).toEqual({ type: "statements", target: "panel", text: 'sec = Section("Organizations that lobbied in-house", "Each one lobbying in-house", [])' });
  });
  it("leaves 'lobbied on' and a firm's client alone", async () => {
    const t = 'sec = Section("Who lobbied on S. 1367", "Firms lobbying for their clients", [])';
    expect(await vetPanelStatement(db, t, new Set())).toEqual({ type: "statements", target: "panel", text: t });
  });
});
