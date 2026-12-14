import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { readCsv, toCsv, toCsvValue } from "@/lib/hunts/csv";
import {
  ACTIVITY_COLUMNS,
  CONVICTION_COLUMNS,
  FILING_COLUMNS,
  FOREIGN_COLUMNS,
  flatten,
} from "@/lib/hunts/parse";
import type { LdaFiling } from "@/lib/sources/lda";

const DIR = fileURLToPath(new URL("../../fixtures/answer-key/", import.meta.url));
const gz = (name: string): string => gunzipSync(readFileSync(DIR + name)).toString("utf8");

type Rows = readonly Record<string, string>[];
let out: ReturnType<typeof flatten>;
let want: Record<"filings" | "activities" | "foreign_and_affiliated" | "convictions", Rows>;

beforeAll(async () => {
  const raw = JSON.parse(gz("raw-filings.json.gz")) as LdaFiling[];
  out = flatten(raw);
  want = {
    filings: await readCsv(DIR + "filings.csv.gz"),
    activities: await readCsv(DIR + "activities.csv.gz"),
    foreign_and_affiliated: await readCsv(DIR + "foreign_and_affiliated.csv.gz"),
    convictions: await readCsv(DIR + "convictions.csv.gz"),
  };
});

/** Collect column mismatches, then assert once so a failure prints the first five. */
function expectNoMismatches(mismatches: readonly string[]): void {
  expect(mismatches.slice(0, 5), `${mismatches.length} mismatches`).toEqual([]);
}

function expectSame(got: Rows, exp: Rows, cols: readonly string[]): void {
  expect(got.length).toBe(exp.length);
  const bad: string[] = [];
  exp.forEach((row, i) => {
    for (const c of cols) if (toCsvValue(got[i][c]) !== toCsvValue(row[c])) bad.push(`row ${i} (${row.filing_uuid}) ${c}: ${JSON.stringify(got[i][c])} != ${JSON.stringify(row[c])}`);
  });
  expectNoMismatches(bad);
}

describe("flatten parity with the toolkit answer key", { timeout: 60_000 }, () => {
  it("row counts match the RUN_DIGEST", () => {
    expect(out.filings).toHaveLength(2731);
    expect(out.activities).toHaveLength(48699);
    expect(out.foreign).toHaveLength(38);
    expect(out.convictions).toHaveLength(0);
  });

  it("every filing column equals the CSV, keyed by filing_uuid", () => {
    const byUuid = new Map(out.filings.map((r) => [r.filing_uuid, r]));
    expect(byUuid.size).toBe(2731);
    const bad: string[] = [];
    for (const exp of want.filings) {
      const got = byUuid.get(exp.filing_uuid);
      if (!got) { bad.push(`${exp.filing_uuid}: missing`); continue; }
      for (const c of FILING_COLUMNS) if (toCsvValue(got[c]) !== toCsvValue(exp[c])) bad.push(`${exp.filing_uuid} ${c}: ${JSON.stringify(got[c])} != ${JSON.stringify(exp[c])}`);
    }
    expectNoMismatches(bad);
  });

  it("activities match as a multiset keyed by filing_uuid and position", () => {
    const pos = new Map<string, number>();
    const key = (r: Record<string, string>): string => {
      const n = pos.get(r.filing_uuid) ?? 0;
      pos.set(r.filing_uuid, n + 1);
      return `${r.filing_uuid}#${n}`;
    };
    const got = new Map(out.activities.map((r) => [key(r), r]));
    pos.clear();
    const bad: string[] = [];
    for (const exp of want.activities) {
      const k = key(exp);
      const g = got.get(k);
      if (!g) { bad.push(`${k}: missing`); continue; }
      for (const c of ACTIVITY_COLUMNS) if (toCsvValue(g[c]) !== toCsvValue(exp[c])) bad.push(`${k} ${c}: ${JSON.stringify(g[c])} != ${JSON.stringify(exp[c])}`);
    }
    expectNoMismatches(bad);
    expect(got.size).toBe(want.activities.length);
  });

  it("foreign and conviction rows match in order", () => {
    expectSame(out.foreign, want.foreign_and_affiliated, FOREIGN_COLUMNS);
    expectSame(out.convictions, want.convictions, CONVICTION_COLUMNS);
  });

  it("serialising our rows reproduces the answer-key files byte for byte", () => {
    expect(toCsv(out.filings, FILING_COLUMNS)).toBe(gz("filings.csv.gz"));
    expect(toCsv(out.activities, ACTIVITY_COLUMNS)).toBe(gz("activities.csv.gz"));
    expect(toCsv(out.foreign, FOREIGN_COLUMNS)).toBe(gz("foreign_and_affiliated.csv.gz"));
    expect(toCsv(out.convictions, CONVICTION_COLUMNS)).toBe(gz("convictions.csv.gz"));
  });
});

describe("toCsvValue (Python csv, QUOTE_MINIMAL)", () => {
  it("quotes delimiter, quote and newline; leaves plain text alone", () => {
    expect(toCsvValue("a,b")).toBe('"a,b"');
    expect(toCsvValue('say "hi"')).toBe('"say ""hi"""');
    expect(toCsvValue("a\nb")).toBe('"a\nb"');
    expect(toCsvValue("plain")).toBe("plain");
    expect(toCsvValue(undefined)).toBe("");
    expect(toCsvValue(null)).toBe("");
  });
});
