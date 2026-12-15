import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { putRecords } from "@/lib/records/cache";
import type { ToolSources } from "@/lib/agent/tools";
import type { LdaFiling } from "@/lib/sources/lda";
import { savedMap, tapContext } from "@/lib/map/tap-context";
import { createInvestigation, persistMap } from "@/lib/ask/persist";
import { readFileSync } from "node:fs";
import { asRecord, cachedRecords } from "./helpers";

const CHAMBER = JSON.parse(readFileSync("tests/fixtures/lda/filings/3754d07c-7ecc-4531-85c0-e4c3de7642a6.json", "utf8")) as LdaFiling;
const CHAMBER_REF = "lda:3754d07c-7ecc-4531-85c0-e4c3de7642a6";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await putRecords(db, [asRecord(CHAMBER), ...cachedRecords().values()]);
}, 240_000);

describe("tapContext", () => {
  it("returns the cached records that name the tapped client", async () => {
    const { records } = await tapContext(db, "client:146969", "map = MapCanvas([], [])");
    expect(records.map((r) => r.ref)).toContain(CHAMBER_REF);
  });

  it("finds a registrant's filings by its filed id", async () => {
    const { records } = await tapContext(db, "registrant:314237", "");
    expect(records).toHaveLength(4);
  });

  it("sends the records with their refs, the existing map, and the tap text naming the node", async () => {
    const { messages } = await tapContext(db, "client:146969", "map = MapCanvas([], [])");
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(messages[0]?.content).toContain(CHAMBER_REF);
    expect(messages[1]?.content).toBe("map = MapCanvas([], [])");
    expect(messages[2]?.content).toContain('node "client:146969"');
    expect(messages[2]?.content).toContain("at most 6 new nodes");
  });

  it("a node with no records returns an empty list and says so, so the model writes no new nodes", async () => {
    const { records, messages } = await tapContext(db, "client:999999999", "map = MapCanvas([], [])");
    expect(records).toEqual([]);
    expect(messages[0]?.content).toMatch(/none found/);
    expect(messages[0]?.content).toMatch(/no new statements/);
  });

  it("on a miss, fetches through the source client and keeps what it returns", async () => {
    const calls: unknown[] = [];
    const sources = {
      searchFilings: async (qy: unknown) => (calls.push(qy), { status: "ok" as const, rows: [{ ...CHAMBER, filing_uuid: "11111111-1111-4111-8111-111111111111", client: { id: 5550001, name: "X" } }], fetchedAt: "2026-12-14T00:00:00.000Z" }),
    } as unknown as ToolSources;
    const { records } = await tapContext(db, "client:5550001", "", { sources });
    expect(calls).toEqual([{ client_id: 5550001 }]);
    expect(records.map((r) => r.ref)).toEqual(["lda:11111111-1111-4111-8111-111111111111"]);
  });

  it("does not call a source when the cache already has records", async () => {
    const sources = { searchFilings: async () => { throw new Error("must not be called"); } } as unknown as ToolSources;
    const { records } = await tapContext(db, "client:146969", "", { sources });
    expect(records.length).toBeGreaterThan(0);
  });

  it("a source that did not answer leaves the node with no records", async () => {
    const sources = { searchFilings: async () => ({ status: "could_not_check", source: "lda", reason: "down" }) } as unknown as ToolSources;
    const { records } = await tapContext(db, "client:5550002", "", { sources });
    expect(records).toEqual([]);
  });
});

describe("savedMap", () => {
  it("writes the saved nodes as MapNode statements and is null for another owner", async () => {
    const id = await createInvestigation(db, "guest:a", { title: "t", startQuestion: "q", personSetting: "reporter" });
    await persistMap(db, id, [{ id: "client:1", kind: "organization", label: 'A "B"', tier: "tentative" }], []);
    const m = await savedMap(db, "guest:a", id);
    expect(m?.nodeIds).toEqual(["client:1"]);
    expect(m?.program).toContain('MapNode("client:1", "organization", "A \\"B\\"", null, "tentative")');
    expect(await savedMap(db, "guest:b", id)).toBeNull();
  });
});
