// The bill card's Try again (the CHIPS run, 2026-12-17): lda.gov was too busy, so the card is read again and its statement written
// in code. Real record: S. 1367's Congress.gov detail. No model call; one reply against the guest's caps.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { BillLobbying, BillResult } from "@/lib/bill/card";
import { handleBillCard } from "@/lib/bill/refetch";
import { createTestDb, type Db } from "@/lib/db/client";
import { getBill } from "@/lib/sources/congress";
import { BILL_ROWS } from "./learn-rows";
import { jar, spentRow } from "./ask-helpers";
import { spendDaily } from "@/lib/db/schema";
import { easternDay } from "@/lib/limits/spend";
import { GUEST_DAILY_REPLIES } from "@/lib/limits/config";
import type { BillStages } from "@/lib/bill/load";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
}, 60_000);

const fixture = JSON.parse(readFileSync("tests/fixtures/congress/s1367-119.json", "utf8")) as Record<string, unknown>;
const route = async (u: URL | RequestInfo) => {
  const p = new URL(String(u)).pathname;
  const part = p.endsWith("/actions") ? fixture.actions : p.endsWith("/cosponsors") ? fixture.cosponsors : p.endsWith("/committees") ? fixture.committees : p.endsWith("/summaries") ? fixture.summaries : p.endsWith("/titles") ? { titles: [], pagination: { count: 0 } } : fixture.bill;
  return new Response(JSON.stringify(part));
};
vi.stubEnv("CONGRESS_API_KEY", "test-key-not-real");
const bill = async (): Promise<BillResult> => {
  const r = await getBill({ congress: 119, type: "s", number: 1367 }, { fetchImpl: route as typeof fetch });
  if (r.status !== "ok") throw new Error("expected ok");
  return { status: "ok", bill: r.rows[0]!, fetchedAt: "2026-12-17T10:00:00.000Z" };
};
const G = "5c2e1f63-9e2f-4a5b-8b68-1e7d3c9f7701";
const post = (body: unknown, lobbying: Promise<BillLobbying> = Promise.resolve({ status: "ok", rows: BILL_ROWS, searched: ['"S. 1367"'] })) =>
  handleBillCard(new Request("http://localhost/api/bills/card", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), { db, cookies: jar(G), today: "2026-12-17", stages: () => ({ bill: bill(), lobbying }) });

describe("POST /api/bills/card", () => {
  it("reads the bill again and returns its card statement, counted in code", async () => {
    const res = await post({ nodeId: "bill:s1367-119" });
    expect(res.status).toBe(200);
    const { statement } = (await res.json()) as { statement: string };
    expect(statement).toMatch(/^bill_card = BillTimeline\(/);
    expect(statement).toContain("NO FAKES Act of 2025");
    expect(statement).not.toContain("busy");
    expect((await spentRow(db, `guest:${G}`))?.replies).toBe(1);
  });

  // Fix 4c (2026-12-18): Try again on a kept busy list could replace the bars with "still being counted". A read again that has
  // no rows sends no statement: the card keeps the bars it had, and says why the new read did not replace them.
  it("a read again with no rows keeps the old card: no statement, and why", async () => {
    for (const [lobbying, says] of [
      [{ status: "not_counted", reason: "late" }, /still being counted.*bars from the earlier read stay/i],
      [{ status: "not_counted", reason: "rate_limited", retryAfterSec: 40 }, /lda\.gov asked the app to wait 40 seconds.*bars from the earlier read stay/i],
      [{ status: "not_counted", reason: "bill_record" }, /Congress\.gov did not answer.*bars from the earlier read stay/i],
      [{ status: "ok", rows: [], searched: ['"S. 1367"'], busy: { read: 0, of: 500, searches: 1 } }, /lda\.gov was too busy.*bars from the earlier read stay/i],
    ] as const) {
      const res = await post({ nodeId: "bill:s1367-119" }, Promise.resolve(lobbying as BillLobbying));
      expect(res.status).toBe(200);
      const body = (await res.json()) as { statement?: string; kept?: string };
      expect(body.statement).toBeUndefined();
      expect(body.kept).toMatch(says);
    }
  });

  it("a read again that finds no filing at all is a result: the card says so (rule 5)", async () => {
    const res = await post({ nodeId: "bill:s1367-119" }, Promise.resolve({ status: "ok", rows: [], searched: ['"S. 1367"'] }));
    const body = (await res.json()) as { statement?: string };
    expect(body.statement).toMatch(/^bill_card = BillTimeline\(/);
  });

  it("refuses anything but a bill box of a loaded Congress", async () => {
    expect((await post({ nodeId: "client:70592" })).status).toBe(400);
    expect((await post({ nodeId: "bill:s1367-116" })).status).toBe(400);
    expect((await post({ nodeId: "bill:s1367-120" })).status).toBe(400);
    expect((await post({})).status).toBe(400);
  });
});

// Fix wave 1 (security review I4): the caps are checked before anything is read from lda.gov, and only one Try again per bill per
// minute per guest reads it again; any other call is served from the cache.
describe("POST /api/bills/card: the caps and the cache", () => {
  const ok: Promise<BillLobbying> = Promise.resolve({ status: "ok", rows: BILL_ROWS, searched: ['"S. 1367"'] });
  const counted = () => {
    const calls: string[] = [];
    const make = (label: string): BillStages => (nodeId) => {
      calls.push(`${label}:${nodeId}`);
      return { bill: bill(), lobbying: ok };
    };
    return { calls, stages: make("cached"), freshStages: make("fresh") };
  };
  const send = (g: string, s: ReturnType<typeof counted>, nodeId = "bill:s1367-119") =>
    handleBillCard(new Request("http://localhost/api/bills/card", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nodeId }) }), { db, cookies: jar(g), today: "2026-12-17", stages: s.stages, freshStages: s.freshStages });

  it("a guest over the cap is refused before any read starts", async () => {
    const g = "5c2e1f63-9e2f-4a5b-8b68-1e7d3c9f7702";
    await db.insert(spendDaily).values({ day: easternDay(), who: `guest:${g}`, cents: 0, replies: GUEST_DAILY_REPLIES });
    const s = counted();
    expect((await send(g, s)).status).toBe(429);
    expect(s.calls).toEqual([]);
  });

  it("the first Try again reads lda.gov again; a second within the minute is served from the cache", async () => {
    const g = "5c2e1f63-9e2f-4a5b-8b68-1e7d3c9f7703";
    const s = counted();
    expect((await send(g, s)).status).toBe(200);
    expect((await send(g, s)).status).toBe(200);
    expect((await send(g, s, "bill:hr1-119")).status).toBe(200); // another bill is its own minute
    expect(s.calls).toEqual(["fresh:bill:s1367-119", "cached:bill:s1367-119", "fresh:bill:hr1-119"]);
  });
});
