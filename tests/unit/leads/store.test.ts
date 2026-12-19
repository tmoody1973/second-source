import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { checks, leads as leadsTable } from "@/lib/db/schema";
import { getLead, listLeads, runCheck, saveLeads } from "@/lib/leads/store";
import { leadWithSteps } from "@/lib/leads/steps";
import { createInvestigation } from "@/lib/ask/persist";
import { raiseLeads } from "@/lib/leads/raise";
import type { HuntRow } from "@/lib/hunts";
import { activity, filing, huntRows, type Fixture } from "../checks/fixture";

let db: Db;
let fx: Fixture;
let radiusRow: HuntRow;
let fanucRow: HuntRow;
const RADIUS = "cf029e6d-05a0-4451-9efa-8444890a9ec0";
const FANUC = "0200656a-c22b-464c-a506-6fe1932e4dde";
beforeAll(async () => {
  db = await createTestDb();
  const h = await huntRows(["peer_anomaly", "foreign_principal"]);
  fx = h.fx;
  radiusRow = h.rows.find((r) => r.filingUuid === RADIUS) as HuntRow;
  fanucRow = h.rows.find((r) => r.filingUuid === FANUC) as HuntRow;
}, 120_000);

const raise = (hr: HuntRow) => raiseLeads([hr], { filings: fx.filings })[0];
const inv = (owner = "guest:3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a11") => createInvestigation(db, owner, { title: "t", startQuestion: "q", personSetting: "reporter" });

describe("lead store (PGlite, real migrations)", () => {
  it("saves and reads back a lead, including its headline, evidence and hunt row (R1)", async () => {
    const l = raise(radiusRow);
    await saveLeads(db, [l]);
    expect(await getLead(db, l.id)).toEqual(l);
    expect((await getLead(db, l.id))?.row).toEqual(radiusRow.row);
  });

  it("saving the same leads twice upserts: one row, and the status earned by checks is kept", async () => {
    const l = raise(fanucRow);
    await saveLeads(db, [l, l]);
    await saveLeads(db, [l]);
    expect((await db.select().from(leadsTable).where(eq(leadsTable.id, l.id)))).toHaveLength(1);
    const a = await inv();
    await runCheck(db, fx, l.id, "fp_line"); // does not rule it out
    await runCheck(db, fx, l.id, "fp_fara", "does_not_rule_it_out", a);
    expect((await getLead(db, l.id, a))?.status).toBe("holds");
    await saveLeads(db, [l]);
    expect((await getLead(db, l.id, a))?.status).toBe("holds");
  });

  it("status is earned only through checks: a lead object claiming holds is stored as open", async () => {
    const l = { ...raise(radiusRow), id: "11111111-1111-5111-8111-111111111111", status: "holds" as const };
    await saveLeads(db, [l]);
    const [stored] = await db.select().from(leadsTable).where(eq(leadsTable.id, l.id));
    expect(stored.status).toBe("open");
    expect((await getLead(db, l.id))?.status).toBe("open");
  });

  it("a dropped lead reads back as dropped with its reason and stays listed (rule 6)", async () => {
    const l = raise(radiusRow);
    await saveLeads(db, [l]);
    const { outcome, lead } = await runCheck(db, fx, l.id, "pa_amend");
    expect(outcome.state).toBe("rules_it_out");
    expect(lead.status).toBe("dropped");
    const back = await getLead(db, l.id);
    expect(back?.status).toBe("dropped");
    expect(back?.droppedBy?.checkId).toBe("pa_amend");
    expect(back?.droppedBy?.resultText).toBe(outcome.resultText);
    expect(back?.droppedBy?.evidenceRefs).toContain("lda:0cbc32ed-55c5-4b5f-bede-4eeecc5de51f");
    expect((await listLeads(db)).map((x) => x.id)).toContain(l.id);
  });

  it("re-running a check updates its row (unique lead + check) instead of adding one", async () => {
    const l = raise(radiusRow);
    await runCheck(db, fx, l.id, "pa_amend");
    await runCheck(db, fx, l.id, "pa_amend");
    expect((await db.select().from(checks).where(eq(checks.leadId, l.id))).filter((c) => c.checkId === "pa_amend")).toHaveLength(1);
    await expect(db.insert(checks).values({ leadId: l.id, checkId: "pa_amend", result: "not_run" })).rejects.toThrow();
  });

  it("a person answer on a code check is rejected; on a person check with no answer it returns needs_you with what code shows", async () => {
    const l = raise(fanucRow);
    await saveLeads(db, [l]);
    await expect(runCheck(db, fx, l.id, "fp_line", "rules_it_out")).rejects.toThrow(/person/);
    const o = (await runCheck(db, fx, l.id, "fp_fara")).outcome;
    expect(o.state).toBe("needs_you");
    expect(o.resultText).toContain("legal research");
  });

  // Final review, Important 3: a rerun with no answer reset an answered step, so a stranger could un-drop a dropped lead.
  it("re-running a person check with no answer keeps that investigation's answer (rule 6)", async () => {
    const l = raise(fanucRow);
    await saveLeads(db, [l]);
    const a = await inv();
    await runCheck(db, fx, l.id, "fp_fara", "rules_it_out", a);
    const again = await runCheck(db, fx, l.id, "fp_fara", undefined, a);
    expect(again.outcome.state).toBe("rules_it_out");
    expect(again.lead.status).toBe("dropped");
    expect((await getLead(db, l.id, a))?.status).toBe("dropped");
  });

  // Final review, Important 3: one guest's answer dropped a lead for every investigation, the presenter's included.
  it("a person's answer counts only in the investigation that gave it; the shared check row stays needs_you", async () => {
    const l = raise(fanucRow);
    await saveLeads(db, [l]);
    const [a, b] = [await inv(), await inv("guest:a1b2c3d4-0000-4000-8000-000000000002")];
    await runCheck(db, fx, l.id, "fp_fara", "rules_it_out", a);
    expect((await getLead(db, l.id, a))?.status).toBe("dropped");
    expect((await getLead(db, l.id, b))?.status).toBe("open");
    expect((await getLead(db, l.id))?.status).toBe("open");
    expect((await leadWithSteps(db, l.id, b))?.steps.find((x) => x.id === "fp_fara")?.state).toBe("needs_you");
    expect((await leadWithSteps(db, l.id, a))?.steps.find((x) => x.id === "fp_fara")?.state).toBe("rules_it_out");
    const [row] = (await db.select().from(checks).where(eq(checks.leadId, l.id))).filter((c) => c.checkId === "fp_fara");
    expect(row.result).toBe("needs_you");
  });

  it("a person's answer with no investigation is refused", async () => {
    const l = raise(fanucRow);
    await saveLeads(db, [l]);
    await expect(runCheck(db, fx, l.id, "fp_fara", "rules_it_out")).rejects.toThrow(/investigation/);
  });

  it("a person's answer is stored as the check's state and decides the verdict", async () => {
    const hr: HuntRow = { patternId: "foreign_principal", filingUuid: FANUC, row: { ...fanucRow.row, ownership_percentage: "100.00" } };
    const l = raise(hr);
    await saveLeads(db, [l]);
    await runCheck(db, fx, l.id, "fp_line");
    const r = await runCheck(db, fx, l.id, "fp_fara", "rules_it_out", await inv());
    expect(r.outcome.state).toBe("rules_it_out");
    expect(r.lead.status).toBe("dropped");
    expect(r.lead.droppedBy?.checkId).toBe("fp_fara");
  });

  it("a check that cannot run says could_not_check and keeps the lead open (rule 5, R4)", async () => {
    const filings = [filing({ filing_uuid: "L", registrant_id: "R1", client_id: "C1", filing_year: "2026" })];
    const rd: HuntRow = { patternId: "revolving_door", filingUuid: "L", row: { filing_uuid: "L", lobbyist: "ANN ONE", covered_position: "Aide (2010-2012)", government_entity: "x", match_kind: "chamber" } };
    const l = raiseLeads([rd], { filings })[0];
    await saveLeads(db, [l]);
    const r = await runCheck(db, { filings }, l.id, "rd_identity");
    expect(r.outcome.state).toBe("could_not_check");
    expect(r.outcome.resultText).toContain("activities");
    expect(r.lead.status).toBe("open");
    const w = await runCheck(db, { filings }, l.id, "rd_window");
    expect(w.lead.status).toBe("dropped");
    void activity;
  });

  it("is checkable on a later visit: the row comes from the database, not from the hunt tables", async () => {
    const l = raise(radiusRow);
    await saveLeads(db, [l]);
    const r = await runCheck(db, { filings: fx.filings }, l.id, "pa_ytd");
    expect(r.outcome.state).not.toBe("could_not_check");
  });

  it("an unknown lead or check id throws", async () => {
    await expect(runCheck(db, fx, "00000000-0000-5000-8000-000000000000", "pa_amend")).rejects.toThrow(/lead/i);
    const l = raise(radiusRow);
    await saveLeads(db, [l]);
    await expect(runCheck(db, fx, l.id, "nope")).rejects.toThrow(/nope/);
  });
});
