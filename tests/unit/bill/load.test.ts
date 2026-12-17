// The bill card's record: fetched from Congress.gov and cached under the same key as the agent's get_bill, so a bill read once
// is read from the cache next time; a record cached before summaries were kept is read again; a source that fails or hangs is
// "could not check", never an empty card.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { billLoader } from "@/lib/bill/load";
import { createTestDb, type Db } from "@/lib/db/client";
import type { ToolSources } from "@/lib/agent/tools";
import { putRecords } from "@/lib/records/cache";
import { syncRuns } from "@/lib/db/schema";
import type { CongressBill } from "@/lib/sources/congress";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
}, 240_000);

const fx = JSON.parse(readFileSync("tests/fixtures/congress/s2455-119.json", "utf8")) as { bill: { bill: Record<string, unknown> } };
const TRAIN: CongressBill = {
  congress: 119, type: "S", number: "2455", title: "TRAIN Act", introducedDate: "2025-07-24", originChamber: "Senate",
  legislationUrl: String(fx.bill.bill.legislationUrl), sponsors: [], cosponsors: [], committees: [], actions: [], latestAction: null, summaries: [], laws: [],
};
const sources = (getBill: ToolSources["getBill"]): ToolSources => ({
  searchFilings: async () => ({ status: "none", fetchedAt: "x" }), getFiling: async () => ({ status: "none", fetchedAt: "x" }), getBill, getReceipts: async () => ({ status: "none", fetchedAt: "x" }),
});

describe("billLoader", () => {
  it("fetches an uncached bill, caches it, and reads it from the cache the next time", async () => {
    let calls = 0;
    const load = billLoader({ db, sources: sources(async () => (calls++, { status: "ok", rows: [TRAIN], fetchedAt: "2026-12-17T10:00:00.000Z" })) });
    const r = await load("bill:s2455-119");
    expect(r).toMatchObject({ status: "ok", bill: { title: "TRAIN Act" }, fetchedAt: "2026-12-17T10:00:00.000Z" });
    expect(await load("bill:s2455-119")).toMatchObject({ status: "ok", bill: { title: "TRAIN Act" } });
    expect(calls).toBe(1);
  });

  it("a bill cached before summaries were kept is read again", async () => {
    const old = { ...TRAIN, number: "3000" };
    delete (old as { summaries?: unknown }).summaries;
    await putRecords(db, [{ ref: "congress:119-s-3000" as never, source: "congress", nativeId: "119-s-3000", url: TRAIN.legislationUrl as string, fetchedAt: "2026-12-16T00:00:00.000Z", payload: old }]);
    await db.insert(syncRuns).values({ source: "congress", query: "bill/119/s/3000", rows: 1, status: "ok", refs: { refs: ["congress:119-s-3000"], fetchedAt: "2026-12-16T00:00:00.000Z" } });
    let calls = 0;
    const load = billLoader({ db, sources: sources(async () => (calls++, { status: "ok", rows: [{ ...TRAIN, number: "3000" }], fetchedAt: "2026-12-17T11:00:00.000Z" })) });
    expect(await load("bill:s3000-119")).toMatchObject({ status: "ok", bill: { summaries: [] }, fetchedAt: "2026-12-17T11:00:00.000Z" });
    expect(calls).toBe(1);
  });

  it("Congress.gov has no such bill: none", async () => {
    expect(await billLoader({ db, sources: sources(async () => ({ status: "none", fetchedAt: "x" })) })("bill:hr9999-119")).toEqual({ status: "none" });
  });

  it("a source that fails, throws or hangs is could not check", async () => {
    const failed = billLoader({ db, sources: sources(async () => ({ status: "could_not_check", source: "congress", reason: "rate_limited" })) });
    expect(await failed("bill:s1-119")).toEqual({ status: "could_not_check" });
    const threw = billLoader({ db, sources: sources(async () => { throw new Error("socket hang up"); }) });
    expect(await threw("bill:s2-119")).toEqual({ status: "could_not_check" });
    const hung = billLoader({ db, sources: sources(() => new Promise(() => undefined)) }, { timeoutMs: 30 });
    expect(await hung("bill:s3-119")).toEqual({ status: "could_not_check" });
  });

  it("not a bill node: not asked", async () => {
    let calls = 0;
    const load = billLoader({ db, sources: sources(async () => (calls++, { status: "none", fetchedAt: "x" })) });
    expect(await load("registrant:1")).toBeNull();
    expect(calls).toBe(0);
  });
});
