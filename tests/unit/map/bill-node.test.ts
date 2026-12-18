// Task 24b, rule 2: the bill the agent looked up comes first on the map. If the model left its box out, the server adds it from
// the bill's own record, with a lobbied_on line for each drawn filing that names the bill's number.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RecordRef } from "@/lib/domain";
import { missingBillStatements, recordsMapStatements } from "@/lib/map/bill-node";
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

// Job C (2026-12-17): the model could not answer, so the server draws the parties from the forms read, newest first, capped.
describe("recordsMapStatements", () => {
  // Test rows only (never shown in the app): ids and names stand in for filed parties.
  const row = (i: number, firm: number, client: number, date: string): FactRow => ({
    ref: `lda:00000000-0000-4000-8000-${String(i).padStart(12, "0")}` as RecordRef, date, year: 2022, period: "Q3 2022", periodKey: 20223, typeCode: "Q3", typeWords: "Report",
    noActivity: false, replaces: 0, firm: { id: firm, name: `FIRM ${firm}` }, client: { id: client, name: `CLIENT ${client}` }, amountUsd: 10000, amountKind: "income", onBehalfOf: false, lobbyists: [],
  });

  it("one box per filer and client and a hired line from each pair's newest filing, never an amount typed in", () => {
    const r = recordsMapStatements([row(1, 7, 70, "2022-07-20"), row(2, 7, 70, "2022-10-20"), row(3, 8, 80, "2022-04-20")], 12);
    expect(r.drawn).toBe(4);
    expect(r.notDrawn).toBe(0);
    const lines = r.text.trim().split("\n").map((l) => parseStatement(l));
    expect(lines.filter((p) => p?.component === "MapNode").map((p) => stringArg(p!.args[0]))).toEqual(["registrant:7", "client:70", "registrant:8", "client:80"]);
    expect(r.text).toContain('MapLink("registrant:7", "client:70", "hired", "lda:00000000-0000-4000-8000-000000000002", "tentative", null, null, "2022-10-20")');
    expect(r.text).not.toMatch(/10000/);
  });

  it("stops at the cap, newest pairs first, and counts the filers and clients left off", () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(i + 1, 100 + i, 200 + i, `2022-${String(i + 1).padStart(2, "0")}-15`));
    const r = recordsMapStatements(rows, 5);
    expect(r.drawn).toBe(4); // two whole pairs: a pair is never split
    expect(r.notDrawn).toBe(16);
    expect(r.text).toContain('"registrant:109"'); // the newest
    expect(r.text).not.toContain('"registrant:100"');
  });

  it("a row with no filer or no client draws nothing for it; no rows is no statements", () => {
    expect(recordsMapStatements([{ ...row(1, 7, 70, "2022-07-20"), client: null }], 12)).toEqual({ text: "", drawn: 0, notDrawn: 1 });
    expect(recordsMapStatements([], 12)).toEqual({ text: "", drawn: 0, notDrawn: 0 });
  });
});
