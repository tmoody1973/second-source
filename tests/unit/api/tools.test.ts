import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { edges, nearMatchDecisions, nodes } from "@/lib/db/schema";
import { createInvestigation, persistMap } from "@/lib/ask/persist";
import { runHuntsTool } from "@/lib/agent/lead-tools";
import { getLead, saveLeads } from "@/lib/leads/store";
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

const OWNER = "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a11";
const STRANGER = "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a99";
const UUIDS = [...cachedRecords().keys()].map((r) => r.slice(4));
const noSources: ToolSources = {
  searchFilings: async () => ({ status: "none", fetchedAt: "2026-12-14T00:00:00.000Z" }),
  getFiling: async () => ({ status: "could_not_check", source: "lda", reason: "timeout" }),
  getBill: async () => ({ status: "none", fetchedAt: "2026-12-14T00:00:00.000Z" }),
  getReceipts: async () => ({ status: "none", fetchedAt: "2026-12-14T00:00:00.000Z" }),
};

const call = (name: string, args: unknown, o: { guest?: string; deps?: Partial<ToolDeps> } = {}) =>
  handleTool(name, new Request(`http://localhost/api/tools/${name}`, { method: "POST", body: typeof args === "string" ? args : JSON.stringify(args) }), {
    db, cookies: jar(o.guest ?? OWNER), sources: noSources, ...o.deps,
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
    const hunted = await runHuntsTool(db, UUIDS);
    const first = hunted.leads[0];
    expect(first).toBeDefined();
    const step = first!.steps.find((s) => s.settledBy === "code") ?? first!.steps[0]!;
    const res = await call("run_check", { leadId: first!.lead.id, checkId: step.id });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.outcome.state).toMatch(/rules_it_out|does_not_rule_it_out|could_not_check|needs_you|not_run/);
    expect(body.lead.id).toBe(first!.lead.id);
    expect(body.lead.status).toMatch(/open|holds|dropped/);
  });

  it("a lead no hunt raised is 404; a check the lead does not have is 400", async () => {
    expect((await call("run_check", { leadId: "00000000-0000-5000-8000-000000000000", checkId: "x" })).status).toBe(404);
    const { leads } = await runHuntsTool(db, UUIDS);
    const res = await call("run_check", { leadId: leads[0]!.lead.id, checkId: "no_such_check" });
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain("no_such_check");
  });

  it("a check that rules a lead out leaves it on file as dropped, never deleted", async () => {
    const { fx, rows } = peers;
    const row = rows.find((r) => r.filingUuid === "cf029e6d-05a0-4451-9efa-8444890a9ec0") as HuntRow;
    const lead = raiseLeads([row], { filings: fx.filings })[0]!;
    await saveLeads(db, [lead]);
    const res = await call("run_check", { leadId: lead.id, checkId: "pa_amend" }, { deps: { checkContext: async () => fx } });
    expect(res.status).toBe(200);
    expect((await res.json()).lead.status).toBe("dropped");
    const back = await call("get_lead", { id: lead.id });
    const kept = await back.json();
    expect(kept.status).toBe("ok");
    expect(kept.lead.status).toBe("dropped");
    expect((await getLead(db, lead.id))?.droppedBy?.checkId).toBe("pa_amend");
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

  it("leave open adds no same_as edge; only an explicit confirm adds one, and neither node changes", async () => {
    const id = await owned();
    const before = await db.select().from(nodes).where(eq(nodes.id, A));
    expect((await call("resolve_near_match", { investigationId: id, a: A, b: B, decision: "open", evidenceRefs: [] })).status).toBe(200);
    expect(await sameAs()).toEqual([]);
    expect((await call("resolve_near_match", { investigationId: id, a: A, b: B, decision: "confirm", evidenceRefs: [`lda:${UUIDS[0]}`] })).status).toBe(200);
    expect(await sameAs()).toHaveLength(1);
    expect(await db.select().from(nodes).where(eq(nodes.id, A))).toEqual(before);
  });

  it("a confirm with no filing behind it is 400", async () => {
    const id = await owned();
    expect((await call("resolve_near_match", { investigationId: id, a: A, b: B, decision: "confirm", evidenceRefs: [] })).status).toBe(400);
  });
});
