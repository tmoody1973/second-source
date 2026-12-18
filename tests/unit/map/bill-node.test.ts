// Task 24b, rule 2: the bill the agent looked up comes first on the map. If the model left its box out, the server adds it from
// the bill's own record, with a lobbied_on line for each drawn filing that names the bill's number.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RecordRef } from "@/lib/domain";
import { missingBillStatements, recordsMapStatements } from "@/lib/map/bill-node";
import { rankClients } from "@/lib/bill/rank";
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

// Ruling 2 (2026-12-18): the model could not answer, so the server draws the ranked clients (lib/bill/rank.ts), one box each, and
// the bill's lines come from each one's newest form (missingBillStatements). No filer boxes: the line's form names the filer.
describe("recordsMapStatements", () => {
  // Test rows only (never shown in the app): ids and names stand in for filed parties.
  const row = (i: number, firm: number, client: number, date: string): FactRow => ({
    ref: `lda:00000000-0000-4000-8000-${String(i).padStart(12, "0")}` as RecordRef, date, year: 2022, period: "Q3 2022", periodKey: 20223, typeCode: "Q3", typeWords: "Report",
    noActivity: false, replaces: 0, firm: { id: firm, name: `FIRM ${firm}` }, client: { id: client, name: `CLIENT ${client}` }, amountUsd: 10000, amountKind: "income", onBehalfOf: false, lobbyists: [],
  });

  it("one box per ranked client, most forms first, with the ref of its newest form; never an amount typed in", () => {
    const ranked = rankClients([row(1, 7, 70, "2022-07-20"), row(2, 7, 70, "2022-10-20"), row(3, 8, 80, "2022-04-20")], 12);
    const r = recordsMapStatements(ranked.top);
    const lines = r.text.trim().split("\n").map((l) => parseStatement(l));
    expect(lines.map((p) => p?.component)).toEqual(["MapNode", "MapNode"]);
    expect(lines.map((p) => stringArg(p!.args[0]))).toEqual(["client:70", "client:80"]);
    expect(r.refs).toEqual(["lda:00000000-0000-4000-8000-000000000002", "lda:00000000-0000-4000-8000-000000000003"]);
    expect(r.text).not.toMatch(/10000/);
  });

  it("no ranked clients is no statements", () => {
    expect(recordsMapStatements([])).toEqual({ text: "", refs: [] });
  });
});
