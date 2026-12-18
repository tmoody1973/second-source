// Task 24b, rule 2: the bill the agent looked up comes first on the map. If the model left its box out, the server adds it from
// the bill's own record, with a lobbied_on line for each drawn filing that names the bill's number.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RecordRef } from "@/lib/domain";
import { missingBillStatements, rankedStatements, similarNameStatements } from "@/lib/map/bill-node";
import type { MapRecord } from "@/lib/bill/rank";
import type { FactRow } from "@/lib/panel/facts";
import { parseStatement, stringArg } from "@/lib/map/statements";
import type { SourceRecord } from "@/lib/records/cache";
import type { CongressBill } from "@/lib/sources/congress";
import type { LdaFiling } from "@/lib/sources/lda";
import { asRecord, cachedRecords } from "./helpers";

const filing = (uuid: string) => asRecord(JSON.parse(readFileSync(`tests/fixtures/lda/filings/${uuid}.json`, "utf8")) as LdaFiling);
// RIAA, Q1 2026, names S. 1367 (the NO FAKES Act); FANUC's Q1 2026 registration does not.
const RIAA = filing("00378105-c9a7-4056-9518-092b71a301a1");
const FANUC = cachedRecords().get("lda:0200656a-c22b-464c-a506-6fe1932e4dde") as SourceRecord;
const records = new Map<RecordRef, SourceRecord>([[RIAA.ref, RIAA], [FANUC.ref, FANUC]]);
const BILL = { congress: 119, type: "s" as const, number: 1367 };
const record: CongressBill = { congress: 119, type: "S", number: "1367", title: "NO FAKES Act of 2025", sponsors: [], cosponsors: [], committees: [], actions: [], latestAction: null };

const drawn = { nodeIds: new Set(["registrant:48827", "client:155665", "registrant:76855", "client:70592"]), solidRefs: [RIAA.ref, FANUC.ref] };
const parsed = (text: string) => text.split("\n").flatMap((l) => parseStatement(l) ?? []);

describe("missingBillStatements", () => {
  it("adds the bill from its record and one lobbied_on line from each drawn filing that names its number", () => {
    const out = parsed(missingBillStatements(BILL, record, drawn, records));
    const node = out.find((p) => p.component === "MapNode");
    expect(node && [0, 1, 2].map((i) => stringArg(node.args[i]))).toEqual(["bill:s1367-119", "bill", "S. 1367 NO FAKES Act of 2025"]);
    const links = out.filter((p) => p.component === "MapLink").map((p) => [0, 1, 2, 3].map((i) => stringArg(p.args[i])));
    // the client end, from the filing's own client id; FANUC's filing does not name the bill, so it gets no line
    expect(links).toEqual([["client:155665", "bill:s1367-119", "lobbied_on", RIAA.ref]]);
    expect(out.filter((p) => p.component === "MapLink").every((p) => stringArg(p.args[4]) === "tentative")).toBe(true); // checkStream decides solid
  });

  it("uses the registrant end when the filing's client is not drawn", () => {
    const out = parsed(missingBillStatements(BILL, record, { nodeIds: new Set(["registrant:48827"]), solidRefs: [RIAA.ref] }, records));
    expect(out.filter((p) => p.component === "MapLink").map((p) => stringArg(p.args[0]))).toEqual(["registrant:48827"]);
  });

  it("adds nothing when the bill is already drawn, has no record, or no drawn filing names it", () => {
    expect(missingBillStatements(BILL, record, { ...drawn, nodeIds: new Set([...drawn.nodeIds, "bill:s1367-119"]) }, records)).toBe("");
    expect(missingBillStatements(BILL, null, drawn, records)).toBe("");
    expect(missingBillStatements(BILL, record, { nodeIds: drawn.nodeIds, solidRefs: [FANUC.ref] }, records)).toBe("");
  });
});

// Rulings 3 and 4 (2026-12-18): the server completes the ranked set the model left out, each record a box of its own with the
// outside firm on its newest form and the lines that form backs, to the map's cap; same-name records get a dashed line only.
describe("rankedStatements and similarNameStatements", () => {
  const ref = (i: number) => `lda:00000000-0000-4000-8000-${String(i).padStart(12, "0")}` as RecordRef;
  // Test records only (never shown in the app): ids and names stand in for filed parties.
  const rec = (i: number, family: string, firm: number | null): MapRecord => ({ id: i, name: `CLIENT ${i}`, ref: ref(i), date: "2022-10-20", firm: firm === null ? null : { id: firm, name: `FIRM ${firm}` }, family });
  const BILL_ID = "bill:hr4346-117";
  const parsed = (text: string) => text.trim().split("\n").filter(Boolean).map((l) => parseStatement(l)!);
  const what = (text: string) => parsed(text).map((p) => [p.component, ...p.args.slice(0, 4).map((a) => stringArg(a))].join(" "));

  it("adds each record the model left out with its firm and hired line; lobbied_on lines only once the bill is on the map", () => {
    const text = rankedStatements([rec(1, "a", 9), rec(2, "b", null)], new Set(["client:1"]), new Set(), BILL_ID, 14);
    expect(what(text)).toEqual([
      `MapNode registrant:9 lobbying_firm FIRM 9 `,
      `MapLink registrant:9 client:1 hired ${ref(1)}`,
      `MapNode client:2 organization CLIENT 2 `,
    ]);
    const withBill = rankedStatements([rec(2, "b", null)], new Set([BILL_ID]), new Set(), BILL_ID, 14);
    expect(what(withBill)).toEqual([`MapNode client:2 organization CLIENT 2 `, `MapLink client:2 ${BILL_ID} lobbied_on ${ref(2)}`]);
    expect(text).not.toMatch(/ground_truth/); // every line goes out tentative: checkStream decides solid from the form
  });

  it("keeps a line already drawn, and stops at the cap, the bill's box counted, so the drawn set stays the top of the ranking", () => {
    expect(rankedStatements([rec(1, "a", 9)], new Set(["client:1", "registrant:9"]), new Set(["registrant:9|client:1"]), BILL_ID, 14)).toBe("");
    // cap 4: the bill (1) and record 1 with its firm (2) fit; record 2 and its firm would make 5, and record 3 after it is not drawn
    const capped = rankedStatements([rec(1, "a", 9), rec(2, "b", 8), rec(3, "c", null)], new Set(), new Set(), BILL_ID, 4);
    expect(parsed(capped).filter((p) => p.component === "MapNode").map((p) => stringArg(p.args[0]))).toEqual(["client:1", "registrant:9"]);
  });

  it("a dashed same_as line between drawn records of one family, in rank order, never solid; none for one record or another family", () => {
    const lines = similarNameStatements([rec(1, "a", 9), rec(2, "b", null), rec(3, "a", 8), rec(4, "a", null)], new Set(["client:1", "client:2", "client:3"]), new Set());
    expect(lines.map(what)).toEqual([[`MapLink client:1 client:3 same_as ${ref(3)}`]]);
    expect(lines.every((l) => parsed(l).every((p) => stringArg(p.args[4]) === "tentative"))).toBe(true);
    expect(similarNameStatements([rec(1, "a", 9), rec(3, "a", 8)], new Set(["client:1", "client:3"]), new Set(["client:3|client:1"]))).toEqual([]);
  });
});
