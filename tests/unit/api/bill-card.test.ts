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

  it("refuses anything but a bill box of a loaded Congress", async () => {
    expect((await post({ nodeId: "client:70592" })).status).toBe(400);
    expect((await post({ nodeId: "bill:s1367-116" })).status).toBe(400);
    expect((await post({ nodeId: "bill:s1367-120" })).status).toBe(400);
    expect((await post({})).status).toBe(400);
  });
});
