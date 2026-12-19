import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import type { BillSearch } from "@/lib/bills/search";
import { handleResolve } from "@/lib/bills/resolve";
import { seedBills } from "./seed";
import { and, eq } from "drizzle-orm";
import { spendDaily } from "@/lib/db/schema";
import { easternDay } from "@/lib/limits/spend";
import { GUEST_DAILY_REPLIES, PERSON_CAP_MESSAGE } from "@/lib/limits/config";
import { jar } from "../api/ask-helpers";
import { vi } from "vitest";
import type { Embedder } from "@/lib/bills/embed";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await seedBills(db);
}, 60_000);

const G = "6d3f2a74-0f3a-4b6c-9c79-2f8e4d0a8801";
const post = (body: unknown, guest = G) => handleResolve(new Request("http://localhost/api/bills/resolve", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) }), { db, cookies: jar(guest) });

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

// Fix wave 1 (security review M6): each search runs a full-text query on the database, so it counts one reply like the other tools.
describe("POST /api/bills/resolve: the caps", () => {
  it("counts one reply per search, and refuses a guest whose day is used up before any query", async () => {
    const g = "6d3f2a74-0f3a-4b6c-9c79-2f8e4d0a8802";
    await post({ phrase: "the chips acts" }, g);
    const row = async () => (await db.select().from(spendDaily).where(and(eq(spendDaily.day, easternDay()), eq(spendDaily.who, `guest:${g}`))))[0];
    expect(await row()).toMatchObject({ replies: 1, cents: 0 });
    await db.update(spendDaily).set({ replies: GUEST_DAILY_REPLIES }).where(and(eq(spendDaily.day, easternDay()), eq(spendDaily.who, `guest:${g}`)));
    const refused = await post({ phrase: "the chips acts" }, g);
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: PERSON_CAP_MESSAGE });
  });
});

// Decision 052: the route passes an embedder; the search by meaning is part of the same one reply, never a second charge.
describe("POST /api/bills/resolve: the search by meaning", () => {
  const g = "6d3f2a74-0f3a-4b6c-9c79-2f8e4d0a8803";
  const call = (embed: Embedder, guest = g) =>
    handleResolve(new Request("http://localhost/api/bills/resolve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phrase: "the chips acts" }) }), { db, cookies: jar(guest), embed });
  const row = async (guest: string) => (await db.select().from(spendDaily).where(and(eq(spendDaily.day, easternDay()), eq(spendDaily.who, `guest:${guest}`))))[0];

  it("counts one reply for the words and the meaning together, and says the meaning search ran", async () => {
    const embed = vi.fn<Embedder>(async () => ({ vector: Array.from({ length: 512 }, () => 0.01), costUsd: 0.00000008 }));
    const res = await call(embed);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", meaning: "checked" });
    expect(embed).toHaveBeenCalledTimes(1);
    expect(await row(g)).toMatchObject({ replies: 1, cents: 0 });
  });

  it("still answers from the words when the embedding call fails, and says the meaning search did not answer", async () => {
    const res = await call(async () => { throw new Error("refused"); }, "6d3f2a74-0f3a-4b6c-9c79-2f8e4d0a8804");
    expect(res.status).toBe(200);
    const r = (await res.json()) as BillSearch;
    expect(r).toMatchObject({ status: "ok", meaning: "unavailable" });
    expect(r.status === "ok" && r.bills[0]?.id).toBe("hr4346-117");
  });

  it("never calls the embedder for a guest whose day is used up", async () => {
    const used = "6d3f2a74-0f3a-4b6c-9c79-2f8e4d0a8805";
    await db.insert(spendDaily).values({ day: easternDay(), who: `guest:${used}`, cents: 0, replies: GUEST_DAILY_REPLIES });
    const embed = vi.fn<Embedder>();
    expect((await call(embed, used)).status).toBe(429);
    expect(embed).not.toHaveBeenCalled();
  });
});
