import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import type { BillSearch } from "@/lib/bills/search";
import { handleResolve } from "@/lib/bills/resolve";
import { seedBills } from "./seed";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await seedBills(db);
}, 60_000);

const post = (body: unknown) => handleResolve(new Request("http://localhost/api/bills/resolve", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) }), { db });

describe("POST /api/bills/resolve", () => {
  it("returns the real bills an act's name finds, with their Congress and Congress.gov page", async () => {
    const res = await post({ phrase: "the chips acts" });
    expect(res.status).toBe(200);
    const r = (await res.json()) as BillSearch;
    expect(r.status === "ok" && r.bills[0]).toMatchObject({ id: "hr4346-117", congress: 117, label: "H.R. 4346", law: "Public Law 117-167", url: "https://www.congress.gov/bill/117th-congress/house-bill/4346" });
  });

  it("says none when no title holds the words", async () => {
    expect(await (await post({ phrase: "free parking for unicorns" })).json()).toMatchObject({ status: "none", missing: expect.arrayContaining(["unicorns"]) });
  });

  it("refuses a body that is not JSON, or a phrase too short or too long", async () => {
    expect((await post("not json")).status).toBe(400);
    expect((await post({ phrase: "a" })).status).toBe(400);
    expect((await post({ phrase: "x".repeat(201) })).status).toBe(400);
  });
});
