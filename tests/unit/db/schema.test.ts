import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { checks, edges, leads, nodes, sourceRecords, spendDaily } from "@/lib/db/schema";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
});

const rec = (recordId: string, ref: string) => ({
  source: "lda",
  recordId,
  ref,
  url: "https://lda.gov/filings/x/",
  payload: { a: 1 },
});

describe("source_records", () => {
  it("rejects a second row with the same (source, record_id)", async () => {
    await db.insert(sourceRecords).values(rec("r1", "lda:r1"));
    await expect(db.insert(sourceRecords).values(rec("r1", "lda:r1-other"))).rejects.toThrow();
  });
});

describe("checks", () => {
  it("rejects a result outside the allowed set", async () => {
    const [lead] = await db
      .insert(leads)
      .values({ patternId: "p", subjectNode: "client:1", evidenceRefs: [] })
      .returning();
    await expect(
      db.insert(checks).values({ leadId: lead.id, checkId: "c", result: "maybe" as never }),
    ).rejects.toThrow();
    await db.insert(checks).values({ leadId: lead.id, checkId: "c", result: "not_run" });
  });
});

describe("spend_daily", () => {
  it("adds cents on upsert for the same (day, who)", async () => {
    const add = (cents: number) =>
      db
        .insert(spendDaily)
        .values({ day: "2026-12-14", who: "guest:a", cents })
        .onConflictDoUpdate({
          target: [spendDaily.day, spendDaily.who],
          set: { cents: sql`${spendDaily.cents} + excluded.cents` },
        });
    await add(5);
    await add(7);
    const rows = await db.select().from(spendDaily);
    expect(rows).toEqual([{ day: "2026-12-14", who: "guest:a", cents: 12, replies: 0 }]);
  });
});

describe("edges", () => {
  it("rejects a relationship outside the domain list", async () => {
    await db.insert(nodes).values([
      { id: "client:1", schema: "organization", name: "A", tier: "ground_truth" },
      { id: "bill:s1-119", schema: "bill", name: "B", tier: "ground_truth" },
    ]);
    const edge = (relationship: string) => ({
      source: "client:1", target: "bill:s1-119", relationship, tier: "ground_truth",
    });
    await expect(db.insert(edges).values(edge("lobbied_for"))).rejects.toThrow();
    await db.insert(edges).values(edge("lobbied_on"));
  });
});

describe("investigation_log and shares (shares wave)", () => {
  it("refuse a log kind outside first, tap and panel, and go with their investigation", async () => {
    const { investigations, investigationLog, shares } = await import("@/lib/db/schema");
    const [inv] = await db.insert(investigations).values({ owner: "guest:x", title: "t", startQuestion: "q" }).returning();
    const row = { investigationId: inv!.id, kind: "first", nodeId: null, person: "reporter", events: [], startedAt: new Date() };
    await db.insert(investigationLog).values(row);
    await expect(db.insert(investigationLog).values({ ...row, kind: "chat" })).rejects.toThrow();
    await db.insert(shares).values({ id: "abcdefghijklmnopqrstuv", investigationId: inv!.id, snapshot: {}, bytes: 2 });
    await db.delete(investigations).where(sql`${investigations.id} = ${inv!.id}`);
    expect((await db.select().from(shares)).length).toBe(0);
    expect((await db.select().from(investigationLog)).length).toBe(0);
  });
});
