// Task 24a: a solid link carries facts copied from its own filing by the server (amount, period, parties, self-filed), never
// the model's. The map ranks organizations and tags an in-house filer from these.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkStream } from "@/lib/map/check-stream";
import { mapLinkViewProps } from "@/lib/map/schema";
import { parseStatement } from "@/lib/map/statements";
import type { RecordRef } from "@/lib/domain";
import type { SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";
import type { StreamEvent } from "@/lib/stream/events";
import { asRecord, cachedRecords, chunked } from "./helpers";

// SPOTIFY USA INC. files for itself: registrant 401103981, client 200564, client_self_select true, expenses $530,000 (Q1 2026).
const SPOTIFY = JSON.parse(readFileSync("tests/fixtures/lda/filings/9c77e617-034a-4699-9be7-ad87582b6061.json", "utf8")) as LdaFiling;
const SPOTIFY_REF = `lda:${SPOTIFY.filing_uuid}` as RecordRef;
const FANUC_REF = "lda:0200656a-c22b-464c-a506-6fe1932e4dde"; // DLA PIPER for FANUC, a registration: no amount, not self-filed

const records = new Map<RecordRef, SourceRecord>([...cachedRecords(), [SPOTIFY_REF, asRecord(SPOTIFY)]]);
const lookup = async (refs: readonly RecordRef[]) => new Map(refs.flatMap((r) => (records.has(r) ? [[r, records.get(r) as SourceRecord] as const] : [])));

const links = async (text: string): Promise<string[]> => {
  const out: StreamEvent[] = [];
  for await (const e of checkStream(chunked(text, 9999), { lookup, maxNewNodes: 12, existingNodeIds: new Set() })) out.push(e);
  return out.flatMap((e) => (e.type === "statements" && e.text.includes("MapLink(") ? [e.text] : []));
};

/** What the renderer reads from a statement: the view props, in their positional order. */
const view = (statement: string) => {
  const p = parseStatement(statement.trim());
  if (!p) throw new Error(`not a statement: ${statement}`);
  const keys = Object.keys(mapLinkViewProps.shape);
  const values = p.args.map((a) => JSON.parse(a) as unknown);
  return mapLinkViewProps.parse(Object.fromEntries(keys.flatMap((k, i) => (values[i] === null || values[i] === undefined ? [] : [[k, values[i]]]))));
};

describe("solid links carry their filing's own facts", () => {
  it("stamps the self-filed flag, both filed ids, the amount and its kind from the record", async () => {
    const [l] = await links(
      [
        'a = MapNode("registrant:401103981", "lobbying_firm", "SPOTIFY USA INC.", null, "tentative")',
        'b = MapNode("client:200564", "organization", "SPOTIFY USA INC.", null, "tentative")',
        `l1 = MapLink("registrant:401103981", "client:200564", "hired", "${SPOTIFY_REF}", "tentative")`,
        "",
      ].join("\n"),
    );
    expect(view(l!)).toMatchObject({
      tier: "ground_truth",
      filedUsd: 530000,
      filedKind: "expenses",
      filedPeriod: "Q1 2026",
      filedFirm: 401103981,
      filedClient: 200564,
      filedDate: "2026-04-20",
      onBehalfOf: false,
      selfFiled: true,
    });
  });

  it("a filing with no amount stamps none, and an outside firm is not self-filed", async () => {
    const [l] = await links(
      [
        'a = MapNode("registrant:76855", "lobbying_firm", "DLA", null, "tentative")',
        'b = MapNode("client:70592", "organization", "FANUC", null, "tentative")',
        `l1 = MapLink("registrant:76855", "client:70592", "hired", "${FANUC_REF}", "tentative", null, null, "2026-01-15")`,
        "",
      ].join("\n"),
    );
    const v = view(l!);
    expect(v.filedUsd).toBeUndefined();
    expect(v.selfFiled).toBe(false);
    expect(v.filedFirm).toBe(76855);
    expect(v.filedClient).toBe(70592);
    expect(v.date).toBe("2026-01-15"); // the model's own arguments keep their places
  });

  it("the model cannot write the facts itself: anything after date is replaced", async () => {
    const [l] = await links(
      [
        'a = MapNode("registrant:76855", "lobbying_firm", "DLA", null, "tentative")',
        'b = MapNode("client:70592", "organization", "FANUC", null, "tentative")',
        `l1 = MapLink("registrant:76855", "client:70592", "hired", "${FANUC_REF}", "tentative", null, null, null, 9999999, "income", "Q4 2030", 1, 2, "2030-01-01", false, true)`,
        "",
      ].join("\n"),
    );
    const v = view(l!);
    expect(v.filedUsd).toBeUndefined();
    expect(v.selfFiled).toBe(false);
    expect(v.filedFirm).toBe(76855);
  });
});

describe("the filing type is stamped, so the map can apply amendments (review I1)", () => {
  it("stamps the filing's own type code", async () => {
    const [l] = await links(
      [
        'a = MapNode("registrant:76855", "lobbying_firm", "DLA PIPER LLP (US)", null, "tentative")',
        'b = MapNode("client:70592", "organization", "FANUC AMERICA CORPORATION", null, "tentative")',
        `l1 = MapLink("registrant:76855", "client:70592", "hired", "${FANUC_REF}", "tentative", null, null, "2026-01-15")`,
      ].join("\n") + "\n",
    );
    const r = records.get(FANUC_REF as RecordRef)?.payload as LdaFiling;
    expect(view(l as string).filedType).toBe(r.filing_type);
  });

  it("stamps the firm's and the client's names as filed, for the line's receipt (task 24b)", async () => {
    const [l] = await links(
      [
        'a = MapNode("registrant:76855", "lobbying_firm", "DLA PIPER", null, "tentative")',
        'b = MapNode("client:70592", "organization", "FANUC", null, "tentative")',
        `l1 = MapLink("registrant:76855", "client:70592", "hired", "${FANUC_REF}", "tentative", null, null, "2026-01-15")`,
      ].join("\n") + "\n",
    );
    const r = records.get(FANUC_REF as RecordRef)?.payload as LdaFiling;
    const v = view(l as string);
    expect([v.filedFirmName, v.filedClientName]).toEqual([r.registrant?.name, r.client?.name]);
  });

  it("stamps the full posting time, which the panel compares to pick the latest amendment (lib/sources/lda.ts applyAmendments)", async () => {
    const [l] = await links(
      [
        'a = MapNode("registrant:76855", "lobbying_firm", "DLA PIPER", null, "tentative")',
        'b = MapNode("client:70592", "organization", "FANUC", null, "tentative")',
        `l1 = MapLink("registrant:76855", "client:70592", "hired", "${FANUC_REF}", "tentative")`,
      ].join("\n") + "\n",
    );
    const r = records.get(FANUC_REF as RecordRef)?.payload as LdaFiling;
    expect(String(r.dt_posted).length).toBeGreaterThan(10); // the fixture carries a time, not only a date
    expect(view(l as string).filedPosted).toBe(r.dt_posted);
  });
});

describe("dollars the model typed never reach the map (review I3)", () => {
  it("drops the model's amount and amount label on every line, solid or not", async () => {
    const [l] = await links(
      [
        'a = MapNode("registrant:76855", "lobbying_firm", "DLA PIPER LLP (US)", null, "tentative")',
        'b = MapNode("client:70592", "organization", "FANUC AMERICA CORPORATION", null, "tentative")',
        `l1 = MapLink("registrant:76855", "client:70592", "hired", "${FANUC_REF}", "tentative", 40000, "$40,000", "2026-01-15")`,
      ].join("\n") + "\n",
    );
    const v = view(l as string);
    expect(v.amountUsd).toBeUndefined();
    expect(v.amountLabel).toBeUndefined();
  });
});

describe("dollars the model typed into a box's name never reach the screen (map re-review)", () => {
  const nodeText = async (text: string): Promise<string[]> => {
    const out: StreamEvent[] = [];
    for await (const e of checkStream(chunked(text, 9999), { lookup, maxNewNodes: 12, existingNodeIds: new Set() })) out.push(e);
    return out.flatMap((e) => (e.type === "statements" && e.text.includes("MapNode(") ? [e.text] : []));
  };
  const args = (s: string) => parseStatement(s.trim())!.args.map((a) => JSON.parse(a) as unknown);

  it("cuts a dollar phrase out of a label, and drops a sublabel that carries dollars", async () => {
    const [firm, lob] = await nodeText(
      [
        'a = MapNode("registrant:76833", "lobbying_firm", "NVG, LLC ($60,000 for S. 1367)", "$60,000 in Q2", "tentative")',
        'b = MapNode("lobbyist:1", "lobbyist", "A LOBBYIST: $5,000", "Listed 2026, 40,000 USD", "tentative")',
      ].join("\n") + "\n",
    );
    expect(args(firm!).slice(2, 4)).toEqual(["NVG, LLC", null]);
    expect(args(lob!).slice(2, 4)).toEqual(["A LOBBYIST", null]);
  });

  it("leaves a name with no dollar text alone, digits included; a sublabel's count goes (rules I5)", async () => {
    const [n] = await nodeText('a = MapNode("client:1", "organization", "3M COMPANY", "Listed on 2 filings", "tentative")\n');
    expect(args(n!).slice(2, 4)).toEqual(["3M COMPANY", "Listed on filings"]);
  });
});
