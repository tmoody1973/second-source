import { fileURLToPath } from "node:url";
import { readCsv } from "@/lib/hunts/csv";
import { runHunts, type HuntRow, type PatternId } from "@/lib/hunts";
import { FILING_COLUMNS, ACTIVITY_COLUMNS, type ActivityRow, type FilingRow } from "@/lib/hunts/parse";
import { raiseLeads } from "@/lib/leads/raise";
import type { Lead } from "@/lib/checks/types";

const FIX = fileURLToPath(new URL("../../fixtures/answer-key/", import.meta.url));

export type Fixture = { filings: readonly FilingRow[]; activities: readonly ActivityRow[]; foreign: readonly Record<string, string>[] };
let cached: Promise<Fixture> | undefined;
export function loadFixture(): Promise<Fixture> {
  cached ??= (async () => ({
    filings: (await readCsv(FIX + "filings.csv.gz")) as unknown as FilingRow[],
    activities: (await readCsv(FIX + "activities.csv.gz")) as unknown as ActivityRow[],
    foreign: await readCsv(FIX + "foreign_and_affiliated.csv.gz"),
  }))();
  return cached;
}

/** The hunt rows of the given patterns over the full answer-key tables. */
export async function huntRows(which: readonly PatternId[]): Promise<{ fx: Fixture; rows: readonly HuntRow[] }> {
  const fx = await loadFixture();
  return { fx, rows: runHunts({ filings: fx.filings, activities: fx.activities, foreign: fx.foreign }, which).rows };
}

export const filing = (over: Record<string, string>): FilingRow =>
  ({ ...Object.fromEntries(FILING_COLUMNS.map((c) => [c, ""])), ...over }) as FilingRow;
export const activity = (over: Record<string, string>): ActivityRow =>
  ({ ...Object.fromEntries(ACTIVITY_COLUMNS.map((c) => [c, ""])), ...over }) as ActivityRow;

/** One lead from a synthetic hunt row, raised over the given tables. */
export function leadOf(
  patternId: PatternId,
  row: Record<string, string>,
  filings: readonly FilingRow[],
  activities?: readonly ActivityRow[],
): Lead {
  const hr: HuntRow = { patternId, filingUuid: row.filing_uuid ?? "", row };
  return raiseLeads([hr], { filings, activities })[0];
}

/** Rule 4 and ruling R6: word-boundary, case-insensitive. */
export const BANNED = /\b(improper|illegal|corrupt|bribe|influence peddling|for|against|motive|intent|wrongdoing|suspicious)\b/i;

/** A headline with every filed value of its row removed, leaving the words our templates wrote. */
export function templateWords(lead: { headline: string; row: Readonly<Record<string, string>> }): string {
  const values = [...new Set(Object.values(lead.row).filter((v) => v.trim() !== ""))].sort((a, b) => b.length - a.length);
  return values.reduce((text, v) => text.split(v).join(" "), lead.headline);
}
