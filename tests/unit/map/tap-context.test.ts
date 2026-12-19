import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { putRecords } from "@/lib/records/cache";
import { sourceRecords, syncRuns } from "@/lib/db/schema";
import type { ToolSources } from "@/lib/agent/tools";
import type { LdaFiling } from "@/lib/sources/lda";
import { nodeRecords, savedMap, tapContext } from "@/lib/map/tap-context";
import { createInvestigation, persistMap } from "@/lib/ask/persist";
import { readFileSync, readdirSync } from "node:fs";
import { asRecord, cachedRecords } from "./helpers";

const CHAMBER = JSON.parse(readFileSync("tests/fixtures/lda/filings/3754d07c-7ecc-4531-85c0-e4c3de7642a6.json", "utf8")) as LdaFiling;
const CHAMBER_REF = "lda:3754d07c-7ecc-4531-85c0-e4c3de7642a6";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  const lda = readdirSync("tests/fixtures/lda/filings").map((f) => asRecord(JSON.parse(readFileSync(`tests/fixtures/lda/filings/${f}`, "utf8")) as LdaFiling));
  await putRecords(db, [asRecord(CHAMBER), ...lda, ...cachedRecords().values()]);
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

  it("a source that did not answer is could_not_check, not 'none found'", async () => {
    const sources = { searchFilings: async () => ({ status: "could_not_check", source: "lda", reason: "down", retryAfterSec: 30 }) } as unknown as ToolSources;
    const r = await tapContext(db, "client:5550002", "", { sources });
    expect(r).toMatchObject({ status: "could_not_check", source: "lda", retryAfterSec: 30, records: [] });
  });

  it("a source that answered with nothing is none", async () => {
    const sources = { searchFilings: async () => ({ status: "none", fetchedAt: "2026-12-14T00:00:00.000Z" }) } as unknown as ToolSources;
    expect(await tapContext(db, "client:5550004", "", { sources })).toMatchObject({ status: "none", source: "lda", records: [] });
  });

  it("a lobbyist or bill with no cached filings cannot be looked up, so it is could_not_check, never none", async () => {
    const sources = { searchFilings: async () => { throw new Error("no verified filter"); } } as unknown as ToolSources;
    expect(await tapContext(db, "lobbyist:999999991", "", { sources })).toMatchObject({ status: "could_not_check", source: "lda" });
    expect(await tapContext(db, "bill:s99999-119", "", { sources })).toMatchObject({ status: "could_not_check", source: "lda" });
    expect(await tapContext(db, "bill:s99999-119", "")).toMatchObject({ status: "could_not_check" });
  });

  it("finds a lobbyist's filings by filed id", async () => {
    const r = await tapContext(db, "lobbyist:139700", "");
    expect(r.status).toBe("ok");
    expect(r.records).toHaveLength(1);
  });

  // Quality review 5: a bill tap read every cached filing (payload::text like '%1367%'). It now reads the refs its own saved bill
  // searches hold (every key for this bill in this Congress, joint ones too) and fetches them by ref.
  it("finds a bill's filings from its own saved searches, by ref, and checks each against the bill", async () => {
    const all = await nodeRecords(db, "bill:s1367-119");
    expect(all.status).toBe("could_not_check"); // no search of this bill saved yet: never "no records found"
    const held = await db.select({ ref: sourceRecords.ref, payload: sourceRecords.payload }).from(sourceRecords);
    const named = held.filter((r) => JSON.stringify(r.payload).includes("1367")).map((r) => r.ref);
    const other = held.find((r) => !JSON.stringify(r.payload).includes("1367") && JSON.stringify(r.payload).includes("filing_uuid"))!.ref;
    await db.insert(syncRuns).values({ source: "lda", query: "bills-newest/119/s1367+hr2794/NO FAKES Act", status: "ok", rows: named.length, refs: { refs: named, fetchedAt: "2026-12-14T00:00:00.000Z" } });
    await db.insert(syncRuns).values({ source: "lda", query: "bills-newest/119/s13670", status: "ok", rows: 1, refs: { refs: [other], fetchedAt: "2026-12-14T00:00:00.000Z" } }); // another bill: not read
    const r = await tapContext(db, "bill:s1367-119", "");
    expect(r.status).toBe("ok");
    expect(r.records).toHaveLength(4); // 3 in the lda fixtures, 1 more an earlier test cached
    expect(r.records.map((x) => x.ref)).not.toContain(other);
  });

  it("returns filings only: a cached LDA client record that names the registrant is not one of its filings", async () => {
    // The live cache holds lda:client:<id> rows whose payload carries a registrant; the hunts cannot read them as filings.
    const client = { id: 61568, client_id: 61568, name: "A CLIENT", registrant: { id: 314237, name: "A FIRM" } };
    await putRecords(db, [{ ref: "lda:client:61568" as never, source: "lda", nativeId: "client:61568", url: "https://lda.gov/api/v1/clients/61568/", fetchedAt: "2026-12-14T00:00:00.000Z", payload: client }]);
    const r = await nodeRecords(db, "registrant:314237");
    expect(r.records).toHaveLength(4);
    expect(r.records.every((x) => (x.payload as LdaFiling).filing_uuid === x.nativeId)).toBe(true);
  });

  it("orders records newest first, then by uuid, and says when the list was cut", async () => {
    const r = await tapContext(db, "registrant:314237", "");
    const posted = r.records.map((x) => String((x.payload as LdaFiling).dt_posted));
    expect([...posted].sort().reverse()).toEqual(posted);
    expect(r.messages[0]?.content).not.toMatch(/cut/);
  });
});

describe("nodeRecords: amendments before the count (T30a: 281 on record beside the card's 271)", () => {
  it("leaves out a report its amendment replaced, so the total counts each report once, and the amendment keeps what it replaced", async () => {
    const fresh = await createTestDb();
    const original = { ...CHAMBER, filing_uuid: "11111111-1111-4111-8111-111111111111", filing_type: "Q3", dt_posted: "2026-10-20T11:56:11-04:00" };
    const amendment = { ...CHAMBER, filing_uuid: "22222222-2222-4222-8222-222222222222", filing_type: "3A", dt_posted: "2026-11-02T09:00:00-04:00" };
    await putRecords(fresh, [asRecord(original), asRecord(amendment)]);
    const r = await nodeRecords(fresh, "client:146969");
    expect(r.total).toBe(1);
    expect(r.records.map((x) => x.nativeId)).toEqual(["22222222-2222-4222-8222-222222222222"]);
    expect((r.records[0]?.payload as LdaFiling).amends).toEqual(["11111111-1111-4111-8111-111111111111"]);
  }, 60_000);
});

describe("savedMap", () => {
  it("writes the saved nodes as MapNode statements and is null for another owner", async () => {
    const id = await createInvestigation(db, "guest:a", { title: "t", startQuestion: "q", personSetting: "reporter" });
    await persistMap(db, id, [{ id: "client:1", kind: "organization", label: 'A "B"', tier: "tentative" }], []);
    const m = await savedMap(db, "guest:a", id);
    expect(m?.nodeIds).toEqual(["client:1"]);
    expect(m?.program).toContain('tn_client_1 = MapNode("client:1", "organization", "A \\"B\\"", null, "tentative")');
    expect(m?.program).toContain("map = MapCanvas([tn_client_1], [])");
    expect(await savedMap(db, "guest:b", id)).toBeNull();
  });
});
