// The server-written figure statements (decision 021): they read cleanly against the panel library, carry the code-computed
// numbers, follow each node kind's recipe, and skip a part that has no data.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RecordRef } from "@/lib/domain";
import { replyErrors } from "@/lib/ask/validate";
import { factRows } from "@/lib/panel/rows";
import { panelFigures } from "@/lib/panel/statements";
import type { SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";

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
