// Finding 5 (Task 19 fix round 2): each lead keeps the filings of the hunts that raised it, per investigation. A check reads the
// FIRST raise's filings, so its outcome does not depend on who runs it; a guest writes a lead's checks only through their own
// investigation's row. PGlite, real migrations.
import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { investigations, leadHunts } from "@/lib/db/schema";
import { createInvestigation } from "@/lib/ask/persist";
import { runHuntsTool } from "@/lib/agent/lead-tools";
import { firstHuntContext, firstHuntFilings, ownsLeadHunt, recordLeadHunts } from "@/lib/leads/hunts";
import { cachedRecords } from "../map/helpers";
import { seedCache } from "../api/ask-helpers";

let db: Db;
let leadId: string;
const UUIDS = [...cachedRecords().keys()].map((r) => r.slice(4));
const inv = (owner: string) => createInvestigation(db, owner, { title: "t", startQuestion: "q", personSetting: "reporter" });
beforeAll(async () => {
  db = await createTestDb();
  await seedCache(db);
  const r = await runHuntsTool(db, UUIDS);
  if (r.status !== "ok" || r.leads.length === 0) throw new Error("no lead raised");
  leadId = r.leads[0]!.lead.id;
}, 240_000);

describe("lead_hunts", () => {
  it("the first raise wins: a later investigation, or the same one again, never replaces the filings a check reads", async () => {
    const [a, b] = [await inv("guest:a"), await inv("guest:b")];
    await recordLeadHunts(db, a, [leadId], UUIDS.slice(0, 4));
    await recordLeadHunts(db, b, [leadId], UUIDS);
    await recordLeadHunts(db, a, [leadId], UUIDS.slice(4)); // on conflict, nothing
    expect(await firstHuntFilings(db, leadId)).toEqual(UUIDS.slice(0, 4));
    const rows = await db.select().from(leadHunts).where(eq(leadHunts.leadId, leadId));
    expect(rows.map((r) => r.filingUuids)).toContainEqual(UUIDS.slice(0, 4));
    expect(rows).toHaveLength(2);
  });

  it("the check context is the first raise's filings only", async () => {
    const ctx = await firstHuntContext(db, leadId);
    expect(ctx).not.toBeNull();
    expect(new Set(ctx!.filings.map((f) => f.filing_uuid))).toEqual(new Set(UUIDS.slice(0, 4)));
  });

  it("two raises at the same instant: the one written first wins, whatever the investigation ids (flaky under load before)", async () => {
    const fresh = await createTestDb();
    await seedCache(fresh);
    const r = await runHuntsTool(fresh, UUIDS);
    if (r.status !== "ok") throw new Error("no lead raised");
    const id = r.leads[0]!.lead.id;
    // The later raise has the smaller id, so an order by investigation id would pick it.
    const [early, late] = ["ffffffff-ffff-4fff-8fff-ffffffffffff", "00000000-0000-4000-8000-000000000001"];
    await fresh.insert(investigations).values([early, late].map((x) => ({ id: x, owner: "guest:t", title: "t", startQuestion: "q", personSetting: "reporter" })));
    const at = new Date("2026-12-17T12:00:00.000Z");
    await fresh.insert(leadHunts).values({ leadId: id, investigationId: early, filingUuids: UUIDS.slice(0, 2), raisedAt: at });
    await fresh.insert(leadHunts).values({ leadId: id, investigationId: late, filingUuids: UUIDS.slice(2, 5), raisedAt: at });
    expect(await firstHuntFilings(fresh, id)).toEqual(UUIDS.slice(0, 2));
  }, 240_000);

  it("a lead with no row has no context", async () => {
    expect(await firstHuntContext(db, "00000000-0000-5000-8000-000000000000")).toBeNull();
  });

  it("a row is written only for a lead that is on file", async () => {
    const c = await inv("guest:c");
    await recordLeadHunts(db, c, ["00000000-0000-5000-8000-000000000001"], UUIDS);
    expect(await db.select().from(leadHunts).where(eq(leadHunts.investigationId, c))).toEqual([]);
  });

  it("ownership: only the owner of an investigation with a row for the lead", async () => {
    const mine = await inv("guest:owner");
    const bare = await inv("guest:owner");
    await recordLeadHunts(db, mine, [leadId], UUIDS);
    expect(await ownsLeadHunt(db, "guest:owner", mine, leadId)).toBe(true);
    expect(await ownsLeadHunt(db, "guest:stranger", mine, leadId)).toBe(false);
    expect(await ownsLeadHunt(db, "guest:owner", bare, leadId)).toBe(false); // owned, but no hunt there raised the lead
  });
});
