// Rules review I7 (rule 6): a dropped lead is shown whether or not the model writes its card. The server adds the store's LeadCard
// for each supplied lead that is dropped and not on the panel, and lists it last in the panel's root.
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { runCheck, saveLeads } from "@/lib/leads/store";
import { raiseLeads } from "@/lib/leads/raise";
import { missingDroppedLeads } from "@/lib/ask/leads";
import type { HuntRow } from "@/lib/hunts";
import { huntRows, type Fixture } from "../checks/fixture";

let db: Db;
let fx: Fixture;
let dropped: string;
let open: string;
const RADIUS = "cf029e6d-05a0-4451-9efa-8444890a9ec0";
const FANUC = "0200656a-c22b-464c-a506-6fe1932e4dde";
beforeAll(async () => {
  db = await createTestDb();
  const h = await huntRows(["peer_anomaly", "foreign_principal"]);
  fx = h.fx;
  const [a, b] = [RADIUS, FANUC].map((u) => raiseLeads([h.rows.find((r) => r.filingUuid === u) as HuntRow], { filings: fx.filings })[0]);
  if (!a || !b) throw new Error("no leads raised");
  await saveLeads(db, [a, b]);
  expect((await runCheck(db, fx, a.id, "pa_amend")).lead.status).toBe("dropped");
  [dropped, open] = [a.id, b.id];
}, 120_000);

const ROOT = 'panel = Panel("A firm", [t])\n';

describe("missingDroppedLeads", () => {
  it("adds the dropped lead the model left out, as the store has it, and lists it last in the root; an open one is left to the model", async () => {
    const out = await missingDroppedLeads(db, [ROOT, 't = TextBlock("A sentence.")\n'], new Set([dropped, open]));
    expect(out).toHaveLength(2);
    expect(out[0]).toMatch(new RegExp(`^dropped_lead_\\w+ = LeadCard\\("${dropped}", .*"dropped"`));
    const name = /^(\w+) =/.exec(out[0] ?? "")?.[1];
    expect(out[1]).toBe(`panel = Panel("A firm", [t, ${name}])\n`);
    expect(out.join("")).not.toContain(open);
  });

  it("nothing when the model already shows the dropped lead, or the panel has no root", async () => {
    expect(await missingDroppedLeads(db, [ROOT, `l = LeadCard("${dropped}", "x", "y", [], "open", [])\n`], new Set([dropped]))).toEqual([]);
    expect(await missingDroppedLeads(db, ['t = TextBlock("A sentence.")\n'], new Set([dropped]))).toEqual([]);
  });
});
