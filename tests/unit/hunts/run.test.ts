import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { runHunts } from "@/lib/hunts";
import { readCsv } from "@/lib/hunts/csv";

const FIX = fileURLToPath(new URL("../../fixtures/", import.meta.url));
let filings: readonly Record<string, string>[];
let activities: readonly Record<string, string>[];
let foreign: readonly Record<string, string>[];
beforeAll(async () => {
  filings = await readCsv(FIX + "answer-key/filings.csv.gz");
  activities = await readCsv(FIX + "answer-key/activities.csv.gz");
  foreign = await readCsv(FIX + "answer-key/foreign_and_affiliated.csv.gz");
});

describe("runHunts", { timeout: 60_000 }, () => {
  it("without activities lists boilerplate, slip and revolving_door as not run, never as empty", () => {
    const r = runHunts({ filings });
    expect([...r.notRun].sort()).toEqual(["boilerplate", "revolving_door", "slip"]);
    // one_shot_whale ran: the answer key has zero whale rows, so none appear and it is not in notRun.
    expect(new Set(r.rows.map((x) => x.patternId))).toEqual(new Set(["peer_anomaly", "foreign_principal"]));
  });

  it("with every table nothing is not run, each row cites a filing, and row holds only CSV columns", () => {
    const r = runHunts({ filings, activities, foreign });
    expect(r.notRun).toEqual([]);
    const counts = Object.fromEntries([...new Set(r.rows.map((x) => x.patternId))].map((p) => [p, r.rows.filter((x) => x.patternId === p).length]));
    expect(counts).toMatchObject({ boilerplate: 1371, revolving_door: 2104, foreign_principal: 20 });
    for (const x of r.rows) expect(x.filingUuid).toBe(x.row.filing_uuid);
    const bp = r.rows.find((x) => x.patternId === "boilerplate");
    expect(bp && "top_registrant_tied_with" in bp.row).toBe(false);
  });

  it("which narrows the run; an unavailable table still reports not run", () => {
    const r = runHunts({ filings }, ["revolving_door", "foreign_principal"]);
    expect(r.notRun).toEqual(["revolving_door"]);
    expect(r.rows.every((x) => x.patternId === "foreign_principal")).toBe(true);
  });
});
