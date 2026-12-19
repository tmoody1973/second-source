import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { nodes } from "@/lib/db/schema";
import { createInvestigation, persistMap } from "@/lib/ask/persist";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
}, 60_000);

describe("persistMap", () => {
  it("a second persist with a different label leaves the node's name unchanged", async () => {
    const [a, b] = [await createInvestigation(db, "guest:1", { title: "a", startQuestion: "a", personSetting: "reporter" }), await createInvestigation(db, "guest:2", { title: "b", startQuestion: "b", personSetting: "reporter" })];
    await persistMap(db, a, [{ id: "client:1", kind: "organization", label: "FANUC AMERICA", tier: "tentative" }], []);
    await persistMap(db, b, [{ id: "client:1", kind: "organization", label: "Renamed by a bad generation", tier: "tentative" }], []);
    const [row] = await db.select().from(nodes).where(eq(nodes.id, "client:1"));
    expect(row?.name).toBe("FANUC AMERICA");
  });
});
