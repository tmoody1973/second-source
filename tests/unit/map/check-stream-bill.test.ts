// Review C1 through the stream: a model line to a bill box is judged against the bill's own record (its introduction date and
// title), which the server looks up beside the filing. Real records: tests/fixtures/lda/{filings,bill-match}, congress/s1367-119.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkStream } from "@/lib/map/check-stream";
import type { RecordRef } from "@/lib/domain";
import type { SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";
import type { StreamEvent } from "@/lib/stream/events";
import { asRecord, chunked } from "./helpers";

const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const SPOTIFY = read("tests/fixtures/lda/filings/9c77e617-034a-4699-9be7-ad87582b6061.json") as LdaFiling; // Q1 2026
const ESA = read("tests/fixtures/lda/bill-match/43876fcf-564b-4783-be19-2512786c6a80.json") as LdaFiling; // Q1 2025
const s1367 = read("tests/fixtures/congress/s1367-119.json").bill.bill;
const BILL: SourceRecord = {
  ref: "congress:119-s-1367" as RecordRef, source: "congress", nativeId: "119-s-1367", url: s1367.legislationUrl, fetchedAt: "2026-12-17T00:00:00.000Z",
  payload: { congress: 119, type: "S", number: "1367", title: s1367.title, introducedDate: s1367.introducedDate, sponsors: [], cosponsors: [], committees: [], actions: [], latestAction: null },
};

const run = async (withBill: boolean): Promise<StreamEvent[]> => {
  const records = new Map<RecordRef, SourceRecord>([[`lda:${SPOTIFY.filing_uuid}` as RecordRef, asRecord(SPOTIFY)], [`lda:${ESA.filing_uuid}` as RecordRef, asRecord(ESA)], ...(withBill ? [[BILL.ref, BILL] as const] : [])]);
  const lookup = async (refs: readonly RecordRef[]) => new Map(refs.flatMap((r) => (records.has(r) ? [[r, records.get(r) as SourceRecord] as const] : [])));
  const text = [
    'b = MapNode("bill:s1367-119", "bill", "S. 1367 NO FAKES Act", null, "tentative")',
    `s = MapNode("client:${SPOTIFY.client?.id}", "organization", "Spotify", null, "tentative")`,
    `e = MapNode("client:${ESA.client?.id}", "organization", "ESA", null, "tentative")`,
    `l1 = MapLink("client:${SPOTIFY.client?.id}", "bill:s1367-119", "lobbied_on", "lda:${SPOTIFY.filing_uuid}", "ground_truth", null, null, null)`,
    `l2 = MapLink("client:${ESA.client?.id}", "bill:s1367-119", "lobbied_on", "lda:${ESA.filing_uuid}", "ground_truth", null, null, null)`,
  ].join("\n");
  const out: StreamEvent[] = [];
  for await (const e of checkStream(chunked(`${text}\n`, 9999), { lookup, maxNewNodes: 12, existingNodeIds: new Set() })) out.push(e);
  return out;
};
const linkTo = (es: StreamEvent[], ref: string) => es.find((e) => e.type === "statements" && e.text.includes("MapLink(") && e.text.includes(ref));

describe("checkStream: lines to a bill (review C1)", () => {
  it("drops the Q1 2025 line to S. 1367 and keeps the 2026 one solid, with the bill's record on file", async () => {
    const es = await run(true);
    expect(es).toContainEqual(expect.objectContaining({ type: "link_dropped", recordRef: `lda:${ESA.filing_uuid}`, reason: "record_does_not_show_link" }));
    expect(linkTo(es, ESA.filing_uuid)).toBeUndefined();
    expect(linkTo(es, SPOTIFY.filing_uuid)).toMatchObject({ text: expect.stringContaining('"ground_truth"') });
  });

  it("draws a bill line dashed when the bill's own record is not on file", async () => {
    const es = await run(false);
    const l = linkTo(es, SPOTIFY.filing_uuid);
    expect(l).toMatchObject({ text: expect.stringContaining('"tentative"') });
    expect(l).not.toMatchObject({ text: expect.stringContaining('"ground_truth"') });
  });
});
