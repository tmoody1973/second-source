import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { checks, edges, leadHunts, leads, nearMatchDecisions, nodes, spendDaily } from "@/lib/db/schema";
import { easternDay } from "@/lib/limits/spend";
import { GUEST_DAILY_REPLIES, GUEST_NETWORK_DAILY_REPLIES, NETWORK_CAP_MESSAGE, PERSON_CAP_MESSAGE } from "@/lib/limits/config";
import { createInvestigation, persistMap } from "@/lib/ask/persist";
import { runHuntsTool } from "@/lib/agent/lead-tools";
import { getLead, saveLeads } from "@/lib/leads/store";
import { recordLeadHunts } from "@/lib/leads/hunts";
import { raiseLeads } from "@/lib/leads/raise";
import type { HuntRow } from "@/lib/hunts";
import { handleTool, type ToolDeps } from "@/lib/tools/handler";
import type { ToolSources } from "@/lib/agent/tools";
import { cachedRecords } from "../map/helpers";
import { jar, seedCache } from "./ask-helpers";
import { huntRows } from "../checks/fixture";

let db: Db;
let peers: Awaited<ReturnType<typeof huntRows>>; // the answer-key fixture is slow to load: once, in the hook
beforeAll(async () => {
  db = await createTestDb();
  await seedCache(db);
  peers = await huntRows(["peer_anomaly"]);
}, 240_000);
beforeEach(async () => {
  await db.delete(spendDaily); // every call is charged (finding 6); each test starts the day fresh
});

const OWNER = "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a11";
const STRANGER = "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a99";
const UUIDS = [...cachedRecords().keys()].map((r) => r.slice(4));
const noSources: ToolSources = {
  searchFilings: async () => ({ status: "none", fetchedAt: "2026-12-14T00:00:00.000Z" }),
  getFiling: async () => ({ status: "could_not_check", source: "lda", reason: "timeout" }),
  getBill: async () => ({ status: "none", fetchedAt: "2026-12-14T00:00:00.000Z" }),
  getReceipts: async () => ({ status: "none", fetchedAt: "2026-12-14T00:00:00.000Z" }),
};

// An investigation of `guest` in which run_hunts raised every lead over UUIDS: the only way that guest may write those leads' checks.
async function huntedBy(guest: string) {
  const investigationId = await createInvestigation(db, `guest:${guest}`, { title: "t", startQuestion: "q", personSetting: "reporter" });
  const hunted = await runHuntsTool(db, UUIDS);
  if (hunted.status !== "ok") throw new Error("no hunt");
  await recordLeadHunts(db, investigationId, hunted.leads.map((l) => l.lead.id), UUIDS);
  return { investigationId, leads: hunted.leads };
}
const codeStep = (l: { steps: readonly { id: string; settledBy: string }[] }) => l.steps.find((s) => s.settledBy === "code") ?? l.steps[0]!;
const call = (name: string, args: unknown, o: { guest?: string; deps?: Partial<ToolDeps>; headers?: HeadersInit } = {}) =>
  handleTool(name, new Request(`http://localhost/api/tools/${name}`, { method: "POST", body: typeof args === "string" ? args : JSON.stringify(args), headers: o.headers }), {
    db, cookies: jar(o.guest ?? OWNER), sources: noSources, ...o.deps,
  });

describe("POST /api/tools/[name]: one network's guests (final review, Important 1)", () => {
  it("a script that drops its cookie gets a new guest each call, and is stopped by its network's cap; another network is not", async () => {
    vi.stubEnv("VERCEL", "1"); // the address is read only on Vercel (security review M10)
    const from = (ip: string) => ({ guest: "not-a-cookie", headers: { "x-forwarded-for": ip } });
    const args = { uuid: UUIDS[0] };
    for (let i = 0; i < GUEST_NETWORK_DAILY_REPLIES; i++) expect((await call("get_filing", args, from("203.0.113.7"))).status).toBe(200);
    const refused = await call("get_filing", args, from("203.0.113.7"));
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: NETWORK_CAP_MESSAGE });
    expect((await call("get_filing", args, from("198.51.100.4"))).status).toBe(200);
    vi.unstubAllEnvs();
  }, 120_000);
});

describe("POST /api/tools/[name]: names and arguments", () => {
  it("an unknown tool name is 404", async () => {
    const res = await call("delete_everything", {});
    expect(res.status).toBe(404);
  });

  it("bad args are 400, and the message never echoes what was sent", async () => {
    const res = await call("run_check", { leadId: "<script>x</script>", checkId: 7 });
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(text).not.toContain("<script>");
    expect(text).toContain("checkId");
  });

  it("a body that is not JSON is 400", async () => {
    expect((await call("get_lead", "{not json")).status).toBe(400);
  });
});

describe("run_check (rule 6)", () => {
  it("with a valid lead and check returns the outcome and the updated lead", async () => {
    const { investigationId, leads: raised } = await huntedBy(OWNER);
    const first = raised[0];
    expect(first).toBeDefined();
    const res = await call("run_check", { leadId: first!.lead.id, checkId: codeStep(first!).id, investigationId });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.outcome.state).toMatch(/rules_it_out|does_not_rule_it_out|could_not_check|needs_you|not_run/);
    expect(body.lead.id).toBe(first!.lead.id);
    expect(body.lead.status).toMatch(/open|holds|dropped/);
  });

  it("a check the lead does not have is 400", async () => {
    const { investigationId, leads } = await huntedBy(OWNER);
    const res = await call("run_check", { leadId: leads[0]!.lead.id, checkId: "no_such_check", investigationId });
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain("no_such_check");
  });

  it("a check that rules a lead out leaves it on file as dropped, never deleted", async () => {
    const { fx, rows } = peers;
    const row = rows.find((r) => r.filingUuid === "cf029e6d-05a0-4451-9efa-8444890a9ec0") as HuntRow;
    const lead = raiseLeads([row], { filings: fx.filings })[0]!;
    await saveLeads(db, [lead]);
    const investigationId = await createInvestigation(db, `guest:${OWNER}`, { title: "t", startQuestion: "q", personSetting: "reporter" });
    await recordLeadHunts(db, investigationId, [lead.id], [row.filingUuid]);
    const res = await call("run_check", { leadId: lead.id, checkId: "pa_amend", investigationId }, { deps: { checkContext: async () => fx } });
    expect(res.status).toBe(200);
    expect((await res.json()).lead.status).toBe("dropped");
    const back = await call("get_lead", { id: lead.id });
    const kept = await back.json();
    expect(kept.status).toBe("ok");
    expect(kept.lead.status).toBe("dropped");
    expect((await getLead(db, lead.id))?.droppedBy?.checkId).toBe("pa_amend");
  });
});

describe("guest limit and ownership (finding 6)", () => {
  const G = "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a55";
  const spent = async (g: string) => (await db.select().from(spendDaily).where(and(eq(spendDaily.day, easternDay()), eq(spendDaily.who, `guest:${g}`))))[0];

  it("every call counts one reply against the guest's daily cap, with no model spend", async () => {
    expect((await call("get_lead", { id: "00000000-0000-5000-8000-000000000000" }, { guest: G })).status).toBe(200);
    expect(await spent(G)).toMatchObject({ replies: 1, cents: 0 });
    expect(await spent("*")).toBeUndefined(); // nothing added to the overall guest ceiling
  });

  it("at the cap a call is refused with the limit message and reaches no source", async () => {
    await db.insert(spendDaily).values({ day: easternDay(), who: `guest:${G}`, cents: 0, replies: GUEST_DAILY_REPLIES });
    const getFiling = vi.fn(noSources.getFiling);
    const res = await call("get_filing", { uuid: "00000000-0000-4000-8000-000000000002" }, { guest: G, deps: { sources: { ...noSources, getFiling } } });
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe(PERSON_CAP_MESSAGE);
    expect(getFiling).not.toHaveBeenCalled();
  });

  const unchanged = async (leadId: string, guest: string, args: Record<string, unknown>) => {
    const before = { lead: await db.select().from(leads).where(eq(leads.id, leadId)), checks: await db.select().from(checks).where(eq(checks.leadId, leadId)) };
    const res = await call("run_check", { leadId, ...args }, { guest });
    expect(res.status).toBe(403);
    expect(await db.select().from(leads).where(eq(leads.id, leadId))).toEqual(before.lead);
    expect(await db.select().from(checks).where(eq(checks.leadId, leadId))).toEqual(before.checks);
    expect(await spent(guest)).toBeUndefined(); // refused before anything is charged
  };

  it("the owner of an investigation whose hunt raised the lead may run its checks", async () => {
    const { investigationId, leads: raised } = await huntedBy(OWNER);
    const res = await call("run_check", { leadId: raised[0]!.lead.id, checkId: codeStep(raised[0]!).id, investigationId });
    expect(res.status).toBe(200);
  });

  it("run_check from another guest is 403, nothing is charged, and no row changes", async () => {
    const { investigationId, leads: raised } = await huntedBy(OWNER);
    await unchanged(raised[0]!.lead.id, STRANGER, { checkId: codeStep(raised[0]!).id, investigationId }); // the owner's investigation
    const own = await createInvestigation(db, `guest:${STRANGER}`, { title: "t", startQuestion: "q", personSetting: "reporter" });
    await unchanged(raised[0]!.lead.id, STRANGER, { checkId: codeStep(raised[0]!).id, investigationId: own }); // theirs, but no hunt there raised it
  });

  it("a lead raised before lead_hunts existed (no row) is 403 for everyone, its owner included", async () => {
    const { fx, rows } = peers;
    const row = rows.find((r) => r.filingUuid === "cf029e6d-05a0-4451-9efa-8444890a9ec0") as HuntRow;
    const lead = raiseLeads([row], { filings: fx.filings })[0]!;
    await saveLeads(db, [lead]);
    await db.delete(leadHunts).where(eq(leadHunts.leadId, lead.id));
    const investigationId = await createInvestigation(db, `guest:${G}`, { title: "t", startQuestion: "q", personSetting: "reporter" });
    await unchanged(lead.id, G, { checkId: "pa_amend", investigationId });
  });

  // Final review, Important 3: a stranger who raised the same lead in their own investigation could drop it for the owner too.
  it("a stranger's person answer in their own investigation never changes the owner's lead", async () => {
    const mine = await huntedBy(OWNER);
    const theirs = await huntedBy(STRANGER);
    const l = mine.leads.find((x) => x.steps.some((s) => s.settledBy === "person"))!;
    const person = l.steps.find((s) => s.settledBy === "person")!;
    const res = await call("run_check", { leadId: l.lead.id, checkId: person.id, investigationId: theirs.investigationId, personAnswer: "rules_it_out" }, { guest: STRANGER });
    expect(res.status).toBe(200);
    expect((await res.json()).lead.status).toBe("dropped"); // in the stranger's own investigation
    expect((await getLead(db, l.lead.id, mine.investigationId))?.status).not.toBe("dropped");
    const owner = await call("run_check", { leadId: l.lead.id, checkId: person.id, investigationId: mine.investigationId });
    expect((await owner.json()).outcome.state).toBe("needs_you");
  });

  it("run_check without an investigation is 400", async () => {
    const res = await call("run_check", { leadId: "00000000-0000-5000-8000-000000000000", checkId: "x" });
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("investigationId");
  });
});

describe("the reads", () => {
  it("get_links returns the links the cached filings back", async () => {
    const res = await call("get_links", { uuids: [UUIDS[0]] });
    expect(res.status).toBe(200);
    expect((await res.json()).links.length).toBeGreaterThan(0);
  });

  it("get_filing goes through the record cache; a source that does not answer says could_not_check", async () => {
    const res = await call("get_filing", { uuid: "00000000-0000-4000-8000-000000000001" });
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("could_not_check");
  });

  it("get_lead for an unknown id says none; an id that is not a lead id is 400", async () => {
    expect((await (await call("get_lead", { id: "00000000-0000-5000-8000-000000000000" })).json()).status).toBe("none");
    expect((await call("get_lead", { id: "nope" })).status).toBe(400);
  });
});

describe("resolve_near_match (rule 3)", () => {
  const A = "client:70592";
  const B = "client:73516";
  async function owned(): Promise<string> {
    const id = await createInvestigation(db, `guest:${OWNER}`, { title: "t", startQuestion: "q", personSetting: "reporter" });
    await persistMap(db, id, [A, B].map((n) => ({ id: n, kind: "organization" as const, label: n, tier: "ground_truth" as const })), []);
    return id;
  }
  const sameAs = () => db.select().from(edges).where(and(eq(edges.relationship, "same_as"), eq(edges.source, A), eq(edges.target, B)));

  it("another guest's investigation is 404 and nothing is written", async () => {
    const id = await owned();
    const res = await call("resolve_near_match", { investigationId: id, a: A, b: B, decision: "confirm", evidenceRefs: [`lda:${UUIDS[0]}`] }, { guest: STRANGER });
    expect(res.status).toBe(404);
    expect(await db.select().from(nearMatchDecisions).where(eq(nearMatchDecisions.investigationId, id))).toEqual([]);
  });

  it("no decision, no merge: a call without the person's decision is 400", async () => {
    const id = await owned();
    expect((await call("resolve_near_match", { investigationId: id, a: A, b: B, evidenceRefs: [] })).status).toBe(400);
    expect(await sameAs()).toEqual([]);
  });

  // Fix wave 1 (security review M2): a guest's confirm is this investigation's answer only. No app-wide same_as edge is written
  // from the guest route, whatever the body says: a guest has no owner path, and the evidence ref is not checked against the pair.
  it("leave open and a guest's confirm both add no same_as edge, even when the body asks for app-wide; neither node changes", async () => {
    const id = await owned();
    const before = await db.select().from(nodes).where(eq(nodes.id, A));
    expect((await call("resolve_near_match", { investigationId: id, a: A, b: B, decision: "open", evidenceRefs: [] })).status).toBe(200);
    expect(await sameAs()).toEqual([]);
    expect((await call("resolve_near_match", { investigationId: id, a: A, b: B, decision: "confirm", evidenceRefs: [`lda:${UUIDS[0]}`], displayOnly: false })).status).toBe(200);
    expect(await sameAs()).toEqual([]);
    expect((await db.select().from(nearMatchDecisions).where(eq(nearMatchDecisions.investigationId, id))).map((d) => d.decision)).toEqual(["confirm"]);
    expect(await db.select().from(nodes).where(eq(nodes.id, A))).toEqual(before);
  });

  it("a confirm with no filing behind it is 400", async () => {
    const id = await owned();
    expect((await call("resolve_near_match", { investigationId: id, a: A, b: B, decision: "confirm", evidenceRefs: [] })).status).toBe(400);
  });

  // Decision 040: after a reload the line asks again; a different answer is refused in plain words naming the saved one, the same
  // answer again is fine, and an answer left open can still be given.
  it("a pair already answered: a different answer is 409 naming the saved one; the same answer again is 200", async () => {
    const id = await owned();
    expect((await call("resolve_near_match", { investigationId: id, a: A, b: B, decision: "reject", evidenceRefs: [], displayOnly: true })).status).toBe(200);
    const res = await call("resolve_near_match", { investigationId: id, a: A, b: B, decision: "confirm", evidenceRefs: [`lda:${UUIDS[0]}`], displayOnly: true });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "You already answered this pair on this map: not the same. That answer stays; it cannot be changed." });
    expect((await call("resolve_near_match", { investigationId: id, a: A, b: B, decision: "reject", evidenceRefs: [], displayOnly: true })).status).toBe(200);
  });

  // Ruling 6 of 2026-12-18 (decision 039): a dashed similar-name line on a bill map is confirmed for this map's display only.
  it("a display-only confirm records the person's answer for this investigation and adds no same_as edge", async () => {
    const C = "client:70608";
    const id = await createInvestigation(db, `guest:${OWNER}`, { title: "t", startQuestion: "q", personSetting: "reporter" });
    await persistMap(db, id, [A, C].map((n) => ({ id: n, kind: "organization" as const, label: n, tier: "tentative" as const })), []);
    const res = await call("resolve_near_match", { investigationId: id, a: A, b: C, decision: "confirm", evidenceRefs: [`lda:${UUIDS[0]}`], displayOnly: true });
    expect(res.status).toBe(200);
    expect((await db.select().from(nearMatchDecisions).where(eq(nearMatchDecisions.investigationId, id))).map((d) => d.decision)).toEqual(["confirm"]);
    expect(await db.select().from(edges).where(and(eq(edges.relationship, "same_as"), eq(edges.source, A), eq(edges.target, C)))).toEqual([]);
  });
});
