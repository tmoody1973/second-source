import { readFileSync } from "node:fs";
import type { RecordRef } from "@/lib/domain";
import type { SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";

const REPLIES = "tests/fixtures/replies";
export const reply = (name: string): string => readFileSync(`${REPLIES}/${name}`, "utf8");

export const REPORTER = "anthropic_claude-sonnet-5.5_effort-low_r1_1-reporter.phase1.txt";
export const SONNET_TAP = "anthropic_claude-sonnet-5.5_effort-low_tap-nodesOnly_r1.phase1.txt";
export const GEMINI_TAP = "google_gemini-3.8-flash_effort-low_tap-nodesOnly_r1.phase1.txt";
export const NO_RECORDS = "anthropic_claude-sonnet-5.5_effort-low_r1_5-no-records.phase1.txt";
export const GEMINI_DEEPER = "google_gemini-3.8-flash_effort-low_r1_3-deeper.phase1.txt";
export const SONNET_DEEPER = "anthropic_claude-sonnet-5.5_effort-low_r1_3-deeper.phase1.txt";
export const SYNTHETIC_TAP_8 = "synthetic-tap-8-new-nodes.phase1.txt";

export const asRecord = (f: LdaFiling): SourceRecord => ({
  ref: `lda:${f.filing_uuid}` as RecordRef,
  source: "lda",
  nativeId: f.filing_uuid,
  url: String(f.url ?? `https://lda.gov/api/v1/filings/${f.filing_uuid}/`),
  fetchedAt: "2026-12-14T00:00:00.000Z",
  payload: f,
});

/** The 15 full filings the Phase 0 replies cite, as a lookup the way checkStream expects it. */
export const cachedRecords = (): ReadonlyMap<RecordRef, SourceRecord> => {
  const filings = JSON.parse(readFileSync(`${REPLIES}/record-cache.json`, "utf8")) as LdaFiling[];
  return new Map(filings.map((f) => [`lda:${f.filing_uuid}` as RecordRef, asRecord(f)]));
};

export const lookupFromCache = async (refs: readonly RecordRef[]): Promise<ReadonlyMap<RecordRef, SourceRecord>> => {
  const all = cachedRecords();
  return new Map(refs.flatMap((r) => (all.has(r) ? [[r, all.get(r) as SourceRecord] as const] : [])));
};

export const chunked = async function* (text: string, size: number): AsyncGenerator<string> {
  for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
};

export const nodeIdsOf = (text: string): string[] =>
  [...text.matchAll(/= MapNode\("([^"]+)"/g)].map((m) => m[1] as string);
