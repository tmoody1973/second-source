// Ruling 2 (2026-12-18): who a bill question draws is ranked in code by the number of forms naming the bill, per client as the
// form names it, ties by the newest posted day. Checked on the real stored H.R. 4346 (117th) list.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chooseFamilies, FAMILY_MAX, familyKey, MAP_ORG_CAP, mapRecords, rankClients, rankFamilies } from "@/lib/bill/rank";
import { factRows } from "@/lib/panel/rows";
import type { SourceRecord } from "@/lib/records/cache";
import { billMatch, namesNumberAndTitle, type LdaFiling } from "@/lib/sources/lda";
import type { FactRow } from "@/lib/panel/facts";
import type { RecordRef } from "@/lib/domain";

const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const filings: LdaFiling[] = read("tests/fixtures/lda/bill-lists/hr4346-117.json").filings;
const titles: string[] = [...new Set<string>(read("tests/fixtures/congress/titles/hr4346-117.json").titles.map((t: { title: string }) => t.title))];
const bill = { type: "hr" as const, number: 4346, congress: 117 };
const facts = { title: "CHIPS and Science Act", titles, introducedDate: "2021-06-30" };
const record = (f: LdaFiling): SourceRecord => ({ ref: `lda:${f.filing_uuid}`, source: "lda", nativeId: f.filing_uuid, url: String(f.filing_document_url), fetchedAt: "2026-12-18T06:08:36.237Z", payload: f });
const matching = filings.filter((f) => billMatch(f, bill, facts).tier === "match");
const rows = factRows(matching.map(record));
const named = new Set<RecordRef>(matching.filter((f) => namesNumberAndTitle(f, bill, titles)).map((f) => `lda:${f.filing_uuid}` as RecordRef));

describe("rankClients over the real H.R. 4346 list", () => {
  const { top, clients } = rankClients(rows, 12, named);

  it("ranks client records by forms naming the bill and a title in one activity, then by forms naming it, ties by newest", () => {
    expect(top).toHaveLength(12);
    expect(clients).toBeGreaterThan(300);
    for (const [a, b] of top.slice(1).map((x, i) => [top[i], x] as const)) {
      const order = a!.named - b.named || a!.forms - b.forms || (a!.newest ?? "").localeCompare(b.newest ?? "");
      expect(order).toBeGreaterThanOrEqual(0);
    }
    // A form count is distinct filings: every one of a client's forms is its own record.
    const first = top[0]!;
    expect(new Set(rows.filter((r) => r.client?.id === first.client.id).map((r) => r.ref)).size).toBe(first.forms);
    expect(first.named).toBeLessThanOrEqual(first.forms);
  });

  it("never joins two clients on a name: Intel Corporation's client ids are counted apart", () => {
    const all = rankClients(rows, 10_000, named).top.filter((c) => c.client.name === "INTEL CORPORATION");
    expect(all.length).toBe(4);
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

// Ruling 2 (2026-12-18): records whose names are the same after a fixed normalization rank together as a name family, and are
// still drawn one box each. Names checked in the stored list, not assumed.
describe("name families over the real H.R. 4346 list", () => {
  const families = rankFamilies(rows, named);
  const keys = families.slice(0, 12).map((f) => f.key);

  it("the top 12 families hold the chip makers that are in the data: Intel first, TSMC Arizona, Applied Materials, Texas Instruments", () => {
    expect(keys[0]).toBe("intel");
    expect(keys).toEqual(expect.arrayContaining(["intel", "tsmc arizona", "applied materials", "texas instruments incorporated"]));
    const intel = families[0]!;
    expect(intel.records.map((r) => r.client.id).sort()).toEqual([126362, 199075, 208545, 213615]);
    expect([intel.named, intel.forms]).toEqual([7, 7]);
    // A family's number is distinct forms across its records, never one record's.
    expect(intel.records.every((r) => r.forms < intel.forms)).toBe(true);
  });

  it("families are ranked by forms naming the bill and a title, then forms naming it, then newest", () => {
    for (const [a, b] of families.slice(1).map((x, i) => [families[i], x] as const)) {
      expect(a!.named - b.named || a!.forms - b.forms || (a!.newest ?? "").localeCompare(b.newest ?? "")).toBeGreaterThanOrEqual(0);
    }
  });

  it("names that differ by a word stay apart: AMD's two names, TSMC and TSMC Arizona", () => {
    const of = (name: string) => families.find((f) => f.records.some((r) => r.client.name === name))?.key;
    expect(of("ADVANCED MICRO DEVICES (AMD)")).not.toBe(of("ADVANCED MICRO DEVICES, INC."));
    expect(of("TSMC ARIZONA")).not.toBe(of("TAIWAN SEMICONDUCTOR MANUFACTURING COMPANY (TSMC)"));
    // The Business Roundtable files under three spellings that differ only in "The", ", Inc." and case: one family.
    expect(families.find((f) => f.key === "business roundtable")?.records.map((r) => r.client.name).sort()).toEqual(
      ["BUSINESS ROUNDTABLE", "BUSINESS ROUNDTABLE", "THE BUSINESS ROUNDTABLE", "THE BUSINESS ROUNDTABLE", "THE BUSINESS ROUNDTABLE, INC."],
    );
  });

  // The owner's rulings of 2026-12-18 (decisions 039 and 040): 14 organization boxes, firms not counted, at most 2 records a family,
  // so the seven families the owner named all fit: Intel, Xcel, Business Roundtable, EEI, TSMC Arizona, Applied Materials, TI.
  it("the map fills 14 organization boxes in family rank order, at most 2 records a family, never skipping a family", () => {
    const set = chooseFamilies(families);
    expect([MAP_ORG_CAP, FAMILY_MAX]).toEqual([14, 2]);
    expect(set.records).toHaveLength(14);
    expect(set.families.map((f) => f.key)).toEqual(families.slice(0, set.families.length).map((f) => f.key)); // the top, in order
    expect(set.families.map((f) => f.key).slice(0, 7)).toEqual(["intel", "xcel energy", "business roundtable", "edison electric institute", "tsmc arizona", "applied materials", "texas instruments incorporated"]);
    for (const f of set.families) expect(set.records.filter((r) => r.family === f.key).length).toBeLessThanOrEqual(FAMILY_MAX);
    // Intel draws its 2 records with the most naming forms; the other two are counted, not drawn.
    const intel = families[0]!;
    expect(set.records.filter((r) => r.family === "intel").map((r) => r.client.id)).toEqual(intel.records.slice(0, 2).map((r) => r.client.id));
  });

  it("each drawn record carries its rank and its family's counts; the family's last drawn record says how many are not drawn", () => {
    const set = chooseFamilies(families);
    const drawn = mapRecords(set);
    expect(drawn.map((r) => r.rank)).toEqual(drawn.map((_, i) => i + 1));
    const intel = drawn.filter((r) => r.family === "intel");
    expect(intel.map((r) => [r.familyForms, r.familyRecords])).toEqual([[7, 4], [7, 4]]);
    expect(intel.map((r) => r.notDrawn)).toEqual([0, 2]);
    const br = drawn.filter((r) => r.family === "business roundtable");
    expect(br.at(-1)?.notDrawn).toBe(3); // 5 records, 2 drawn
    expect(drawn.filter((r) => r.family === "xcel energy").map((r) => r.notDrawn)).toEqual([0]);
  });

  it("a family cut short by the cap gives what fits, and its note counts the rest", () => {
    const set = chooseFamilies(families, 4);
    expect(set.records.map((r) => r.family)).toEqual(["intel", "intel", "xcel energy", "business roundtable"]);
    expect(mapRecords(set).at(-1)?.notDrawn).toBe(4);
  });
});

describe("namesNumberAndTitle", () => {
  const f = (description: string) => ({ filing_uuid: "x", filing_year: 2022, lobbying_activities: [{ description }] }) as unknown as LdaFiling;
  it("needs the number and a title in the same activity, whole words, with no year", () => {
    expect(namesNumberAndTitle(f("H.R. 4346, Legislative Branch Appropriations Act, 2022 (includes the CHIPS and Science Act)"), bill, titles)).toBe(true);
    expect(namesNumberAndTitle(f("H.R. 4346, the CHIPS Act"), bill, titles)).toBe(true);
    expect(namesNumberAndTitle(f("H.R. 4346 semiconductor provisions"), bill, titles)).toBe(false);
    expect(namesNumberAndTitle(f("CHIPS and Sciences Act (H.R. 4346, P.L. 117-167)"), bill, titles)).toBe(false); // not one of its titles
    const two = { filing_uuid: "y", filing_year: 2022, lobbying_activities: [{ description: "H.R. 4346" }, { description: "CHIPS and Science Act" }] } as unknown as LdaFiling;
    expect(namesNumberAndTitle(two, bill, titles)).toBe(false); // two activities, not one
  });
});

describe("familyKey", () => {
  it("drops case, punctuation, a leading or trailing The, \"&\" for \"and\", and trailing Inc, Corp, Corporation, LLC, Co, Company, Ltd", () => {
    expect(familyKey("Intel Corp.")).toBe(familyKey("INTEL CORPORATION"));
    expect(familyKey("SAMSUNG ELECTRONICS CO., LTD.")).toBe("samsung electronics");
    expect(familyKey("Procter & Gamble Company")).toBe(familyKey("PROCTER AND GAMBLE"));
    expect(familyKey("Roundtable, The")).toBe(familyKey("The Roundtable, Inc."));
  });
  it("never merges names that differ by a word, an initial or a suffix it does not list", () => {
    expect(familyKey("ACME ROBOTICS INC")).not.toBe(familyKey("ACME ROBOTICS FOUNDATION INC"));
    expect(familyKey("MICRON TECHNOLOGY, INC.")).not.toBe(familyKey("MICRON"));
    expect(familyKey("TEXAS INSTRUMENTS INCORPORATED")).not.toBe(familyKey("TEXAS INSTRUMENTS"));
    expect(familyKey("GENERAL MOTORS HOLDINGS LLC")).not.toBe(familyKey("GENERAL MOTORS"));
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

  it("puts forms naming the bill and a title first: one such form outranks two that give the number only", () => {
    const r = rankClients([row("a", 1, "2022-01-01"), row("b", 1, "2022-02-01"), row("c", 2, "2021-01-01")], 2, new Set<RecordRef>(["lda:c"]));
    expect(r.top.map((c) => [c.client.id, c.named, c.forms])).toEqual([[2, 1, 1], [1, 0, 2]]);
  });
});
