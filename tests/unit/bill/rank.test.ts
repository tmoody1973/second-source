// Ruling 2 (2026-12-18): who a bill question draws is ranked in code by the number of forms naming the bill, per client as the
// form names it, ties by the newest posted day. Checked on the real stored H.R. 4346 (117th) list.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rankClients } from "@/lib/bill/rank";
import { factRows } from "@/lib/panel/rows";
import type { SourceRecord } from "@/lib/records/cache";
import { billMatch, type LdaFiling } from "@/lib/sources/lda";
import type { FactRow } from "@/lib/panel/facts";

const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const filings: LdaFiling[] = read("tests/fixtures/lda/bill-lists/hr4346-117.json").filings;
const titles: string[] = [...new Set<string>(read("tests/fixtures/congress/titles/hr4346-117.json").titles.map((t: { title: string }) => t.title))];
const bill = { type: "hr" as const, number: 4346, congress: 117 };
const facts = { title: "CHIPS and Science Act", titles, introducedDate: "2021-06-30" };
const record = (f: LdaFiling): SourceRecord => ({ ref: `lda:${f.filing_uuid}`, source: "lda", nativeId: f.filing_uuid, url: String(f.filing_document_url), fetchedAt: "2026-12-18T06:08:36.237Z", payload: f });
const rows = factRows(filings.filter((f) => billMatch(f, bill, facts).tier === "match").map(record));

describe("rankClients over the real H.R. 4346 list", () => {
  const { top, clients } = rankClients(rows, 12);

  it("ranks the 12 clients with the most forms naming the bill, most first, ties by the newest posted day", () => {
    expect(top).toHaveLength(12);
    expect(clients).toBeGreaterThan(300);
    for (const [a, b] of top.slice(1).map((x, i) => [top[i], x] as const)) {
      expect(a!.forms > b.forms || (a!.forms === b.forms && (a!.newest ?? "") >= (b.newest ?? ""))).toBe(true);
    }
    // A form count is distinct filings: every one of a client's forms is its own record.
    const first = top[0]!;
    expect(new Set(rows.filter((r) => r.client?.id === first.client.id).map((r) => r.ref)).size).toBe(first.forms);
  });

  it("holds the CHIPS-era filer the records rank there: SK hynix's Solidigm, through Forbes-Tate", () => {
    // Names checked in the stored list, not assumed: of the chip makers, only this client id has three forms naming H.R. 4346.
    const names = top.map((c) => c.client.name);
    expect(names).toContain("SK HYNIX NAND PRODUCT SOLUTIONS CORP. D/B/A/SOLIDIGM");
    expect(top.find((c) => c.client.name.startsWith("SK HYNIX NAND"))).toMatchObject({ forms: 3, firm: { name: "FORBES-TATE" } });
  });

  it("never joins two clients on a name: Intel Corporation's client ids are counted apart", () => {
    const all = rankClients(rows, 10_000).top.filter((c) => c.client.name === "INTEL CORPORATION");
    expect(all.length).toBeGreaterThan(1);
    expect(new Set(all.map((c) => c.client.id)).size).toBe(all.length);
  });

  it("each ranked client's line is its newest form, and that form names the bill", () => {
    const byRef = new Map(filings.map((f) => [`lda:${f.filing_uuid}`, f]));
    for (const c of top) {
      const own = rows.filter((r) => r.client?.id === c.client.id).map((r) => r.date ?? "");
      expect(c.newest).toBe(own.sort().at(-1));
      expect(billMatch(byRef.get(c.ref) as LdaFiling, bill, facts).tier).toBe("match");
    }
  });
});

describe("rankClients", () => {
  const row = (ref: string, client: number, date: string): FactRow =>
    ({ ref: `lda:${ref}`, date, year: 2022, period: null, periodKey: null, typeCode: "Q3", typeWords: "Report", noActivity: false, replaces: 0, firm: { id: 1, name: "F" }, client: { id: client, name: `C${client}` }, amountUsd: null, amountKind: null, onBehalfOf: false, lobbyists: [] }) as FactRow;

  it("breaks a tie by the newest form, then by id, and says how many clients there were", () => {
    const r = rankClients([row("a", 1, "2022-01-01"), row("b", 2, "2022-03-01"), row("c", 3, "2022-03-01"), row("d", 1, "2022-02-01")], 2);
    expect(r.top.map((c) => [c.client.id, c.forms])).toEqual([[1, 2], [2, 1]]);
    expect(r.clients).toBe(3);
  });
});
