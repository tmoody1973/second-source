import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { REVOLVING_DOOR_COLUMNS, revolvingDoor } from "@/lib/hunts/revolving-door";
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
  want = parseRows(readFileSync(KEY + "revolving_door.csv", "utf8"));
});

describe("revolving_door parity with the toolkit answer key", { timeout: 60_000 }, () => {
  it("returns the 2,104 rows of revolving_door.csv, every column equal, in key order", () => {
    const got = revolvingDoor(activities, filings);
    expect(got).toHaveLength(2104);
    expect(want).toHaveLength(2104);
    const bad: string[] = [];
    want.forEach((row, i) => {
      for (const c of REVOLVING_DOOR_COLUMNS) {
        if (toCsvValue(got[i]?.[c]) !== toCsvValue(row[c])) {
          bad.push(`row ${i} (${row.filing_uuid}) ${c}: ${JSON.stringify(got[i]?.[c])} != ${JSON.stringify(row[c])}`);
        }
      }
    });
    expect(bad.slice(0, 5), `${bad.length} mismatches`).toEqual([]);
  });
});

describe("revolving_door match rule on small inputs", () => {
  const act = (entities: string, position: string, uuid = "f1", first = "Ann") => ({
    filing_uuid: uuid, registrant_name: "R", client_name: "C", lobbyist_first_name: first,
    lobbyist_last_name: "Lee", covered_position: position, government_entities: entities,
  });
  const kinds = (rows: readonly Record<string, string>[]) => rows.map((r) => `${r.government_entity}:${r.match_kind}`);

  it("body_named needs every distinctive word of the body in the position", () => {
    expect(kinds(revolvingDoor([act("Department of Energy", "Staff, Energy Department")]))).toEqual(["Department of Energy:body_named"]);
    expect(revolvingDoor([act("Department of Energy", "Staff, Treasury Department")])).toHaveLength(0);
    expect(revolvingDoor([act("Federal Trade Commission", "Trade advisor")])).toHaveLength(0);
  });

  it("a chamber entity matches only a chamber word, as kind chamber, and sorts after body_named", () => {
    const rows = revolvingDoor([act("Senate; Department of Energy", "Senator's aide, Energy")]);
    expect(kinds(rows)).toEqual(["Department of Energy:body_named", "Senate:chamber"]);
    expect(revolvingDoor([act("House of Representatives", "Senate aide")])).toHaveLength(0);
  });

  it("an all-generic body matches on its whole phrase; empty position or entities drop the row", () => {
    expect(kinds(revolvingDoor([act("Executive Office of the President", "Executive Office of the President aide")]))).toHaveLength(1);
    expect(revolvingDoor([act("Executive Office of the President", "Chief of Staff")])).toHaveLength(0);
    expect(revolvingDoor([act("", "Senator")])).toHaveLength(0);
    expect(revolvingDoor([act("Senate", " ")])).toHaveLength(0);
  });

  it("the same lobbyist, filing, body and kind counts once", () => {
    expect(revolvingDoor([act("Senate", "Senator"), act("Senate", "Senator")])).toHaveLength(1);
    expect(revolvingDoor([act("Senate", "Senator"), act("Senate", "Senator", "f1", "Bob")])).toHaveLength(2);
  });
});
