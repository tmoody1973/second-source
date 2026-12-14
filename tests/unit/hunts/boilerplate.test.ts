import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { BOILERPLATE_COLUMNS, boilerplate } from "@/lib/hunts/boilerplate";
import { parseCsv, readCsv, toCsvValue } from "@/lib/hunts/csv";
import type { ActivityRow, FilingRow } from "@/lib/hunts/parse";

const FIX = fileURLToPath(new URL("../../fixtures/", import.meta.url));
const KEY = fileURLToPath(new URL("../../../scripts/phase0/out/answer-key/hunts_2026_quoted_ai/", import.meta.url));

function parseRows(text: string): Record<string, string>[] {
  const [header, ...body] = parseCsv(text);
  return body.map((cells) => Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ""])));
}

let filings: readonly FilingRow[];
let activities: readonly ActivityRow[];
let want: readonly Record<string, string>[];
beforeAll(async () => {
  filings = (await readCsv(FIX + "answer-key/filings.csv.gz")) as unknown as FilingRow[];
  activities = (await readCsv(FIX + "answer-key/activities.csv.gz")) as unknown as ActivityRow[];
  want = parseRows(readFileSync(KEY + "boilerplate.csv", "utf8"));
});

describe("boilerplate parity with the toolkit answer key", { timeout: 60_000 }, () => {
  it("returns the 1,371 rows of boilerplate.csv, every column equal; tied top_registrant may be any tied name", () => {
    const got = boilerplate(activities, { filings });
    expect(got).toHaveLength(1371);
    expect(want).toHaveLength(1371);
    const bad: string[] = [];
    let tieRows = 0;
    want.forEach((row, i) => {
      const tied = got[i]?.top_registrant_tied_with ?? [];
      if (tied.length > 0) tieRows++;
      for (const c of BOILERPLATE_COLUMNS) {
        // Upstream picks among tied registrants by Python set order (hash-seed dependent), so only
        // the membership of the tie set is checkable there.
        if (c === "top_registrant" && tied.length > 0) {
          if (![got[i].top_registrant, ...tied].includes(row[c])) bad.push(`row ${i} (${row.filing_uuid}) ${c}: ${row[c]} not in tie set`);
        } else if (toCsvValue(got[i]?.[c]) !== toCsvValue(row[c])) {
          bad.push(`row ${i} (${row.filing_uuid}) ${c}: ${JSON.stringify(got[i]?.[c])} != ${JSON.stringify(row[c])}`);
        }
      }
    });
    expect(bad.slice(0, 5), `${bad.length} mismatches`).toEqual([]);
    expect(tieRows).toBe(TIE_ROWS);
  });
});

const TIE_ROWS = 44;

describe("boilerplate thresholds on small inputs", () => {
  const act = (uuid: string, reg: string, client: string, description = "Issues related to AI.") =>
    ({ filing_uuid: uuid, registrant_name: reg, client_name: client, description });
  // Five filings carry one phrase: registrant A files four of them (0.8) for three clients.
  const five = [
    act("f1", "A", "c1"), act("f2", "A", "c2"), act("f3", "A", "c3"), act("f4", "A", "c1"), act("f5", "B", "c4"),
  ];

  it("min_copies: three filings qualify at 3, not at 4", () => {
    expect(boilerplate(five.slice(0, 3))).toHaveLength(1);
    expect(boilerplate(five.slice(0, 2))).toHaveLength(0);
    expect(boilerplate(five.slice(0, 3), { minCopies: 4 })).toHaveLength(0);
  });

  it("mill_share is inclusive: 4 of 5 is a mill at 0.8, not at 0.81", () => {
    expect(boilerplate(five)[0]).toMatchObject({ kind: "mill", top_registrant: "A", top_registrant_share: "0.80", n_filings: "5", n_clients: "4" });
    expect(boilerplate(five, { millShare: 0.81 })[0].kind).toBe("repeat");
  });

  it("three registrants on one phrase is the herd; trailing dot, case and spacing do not split a phrase", () => {
    const rows = [act("f1", "A", "c1", "Issues  related to AI."), act("f2", "B", "c2", "issues related to ai"), act("f3", "C", "c3")];
    const out = boilerplate(rows);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: "herd", n_registrants: "3", description: "Issues related to AI." });
  });

  it("one row per lobbyist on an activity counts once per filing", () => {
    const rows = [act("f1", "A", "c1"), act("f1", "A", "c1"), act("f2", "A", "c1")];
    expect(boilerplate(rows)).toHaveLength(0);
  });

  it("a tie for top registrant goes to the code-point-smaller name; the other is listed as tied", () => {
    const rows = [act("f1", "ZED", "c1"), act("f2", "ABC", "c2"), act("f3", "ZED", "c3"), act("f4", "ABC", "c4")];
    expect(boilerplate(rows)[0]).toMatchObject({ top_registrant: "ABC", top_registrant_tied_with: ["ZED"] });
  });

  it("no tie leaves tied_with empty", () => {
    const rows = [act("f1", "ZED", "c1"), act("f2", "ABC", "c2"), act("f3", "ZED", "c3")];
    expect(boilerplate(rows)[0]).toMatchObject({ top_registrant: "ZED", top_registrant_tied_with: [] });
  });
});

