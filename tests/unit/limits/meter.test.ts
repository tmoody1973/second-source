// Fix wave 1 (security review C1, I1): what a model call is finally charged, from what AI Gateway reported it cost.
import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { spendDaily } from "@/lib/db/schema";
import { COST_CENTS, GUEST_NETWORK_DAILY_CENTS } from "@/lib/limits/config";
import { spendMeter, usdToCents } from "@/lib/limits/meter";
import { charge, reserveCents } from "@/lib/limits/spend";

const DAY = "2026-12-15";
const NET = "net:0123456789abcdef";
const G = { kind: "guest", id: "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a11", network: NET } as const;
const FA = reserveCents("first_answer");

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
}, 60_000);
const row = async (who: string) => (await db.select().from(spendDaily).where(and(eq(spendDaily.day, DAY), eq(spendDaily.who, who))))[0];

describe("usdToCents", () => {
  it("rounds up to the next whole cent, without float noise", () => {
    expect(usdToCents(0.25)).toBe(25); // 0.25 * 100 is 25.000000000000004 in floats
    expect(usdToCents(0.2501)).toBe(26);
    expect(usdToCents(0)).toBe(0);
  });
});

describe("spendMeter", () => {
  it("ends a call at the cost the Gateway reported, giving back the rest of the reserve", async () => {
    await charge(db, G, "first_answer", DAY);
    const m = spendMeter(db, G, "first_answer", DAY);
    m.onUsage(0.12);
    m.onUsage(0.101);
    await m.settle({ refundable: false, aborted: false });
    expect(await row(NET)).toMatchObject({ cents: 23, replies: 1 });
  });

  it("keeps the estimate when the Gateway reported nothing", async () => {
    await charge(db, G, "panel", DAY);
    await spendMeter(db, G, "panel", DAY).settle({ refundable: false, aborted: false });
    expect(await row(NET)).toMatchObject({ cents: COST_CENTS.panel, replies: 1 });
  });

  it("a person who leaves keeps at least the estimate on the rows: the step in flight was billed too (I1)", async () => {
    await charge(db, G, "first_answer", DAY);
    const m = spendMeter(db, G, "first_answer", DAY);
    m.onUsage(0.03);
    await m.settle({ refundable: false, aborted: true });
    expect(await row(NET)).toMatchObject({ cents: COST_CENTS.first_answer, replies: 1 });
  });

  it("a refused call gives back its reply and what it did not measure", async () => {
    await charge(db, G, "tap_map", DAY);
    await spendMeter(db, G, "tap_map", DAY).settle({ refundable: true, aborted: false });
    expect(await row(NET)).toMatchObject({ cents: 0, replies: 0 });
  });

  it("tops up past the reserve while the caps allow, and stops the session when one would be crossed (C1)", async () => {
    await charge(db, G, "first_answer", DAY);
    const m = spendMeter(db, G, "first_answer", DAY);
    m.onUsage(1.04); // past the $1 reserve: one more step ran
    await m.idle();
    expect(m.signal.aborted).toBe(false);
    expect((await row(NET))?.cents).toBe(104);
    await db.update(spendDaily).set({ cents: GUEST_NETWORK_DAILY_CENTS }).where(and(eq(spendDaily.day, DAY), eq(spendDaily.who, NET))); // others filled the network
    m.onUsage(0.05);
    await m.idle();
    expect(m.signal.aborted).toBe(true);
    await m.settle({ refundable: false, aborted: false });
    expect((await row(`guest:${G.id}`))?.cents).toBe(109); // what was spent is recorded: the step had already run
  });

  it("a first answer that stays inside its reserve never tops up", async () => {
    await charge(db, G, "first_answer", DAY);
    const m = spendMeter(db, G, "first_answer", DAY);
    for (let i = 0; i < 9; i++) m.onUsage(0.1);
    await m.idle();
    expect((await row(NET))?.cents).toBe(FA);
    expect(m.signal.aborted).toBe(false);
  });
});
