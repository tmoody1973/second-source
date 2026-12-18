import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { edges, investigations, nearMatchDecisions, nodes } from "@/lib/db/schema";
import { nodeId } from "@/lib/domain";
import { resolveNearMatch } from "@/lib/leads/near-match";

let db: Db;
let inv: string;
// Two real filed identifiers: a lobbying client id (lda.gov) and an FEC committee id.
const A = nodeId("client", "70608");
const B = nodeId("fec_committee", "C00694323");
const C = nodeId("client", "73516");
const REF = "lda:0200656a-c22b-464c-a506-6fe1932e4dde" as const;
const REF2 = "fec:4011020231666600007" as const;
const NODE_A = { id: A, schema: "organization", name: "FIVETRAN INC.", identifiers: { client_id: "70608" }, tier: "ground_truth" };
const NODE_B = { id: B, schema: "organization", name: "FIVETRAN PAC", identifiers: { fec_committee_id: "C00694323" }, tier: "ground_truth" };
const NODE_C = { id: C, schema: "organization", name: "FIVETRAN, INC.", identifiers: { client_id: "73516" }, tier: "ground_truth" };

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(nodes).values([NODE_A, NODE_B, NODE_C]);
  [{ id: inv }] = await db.insert(investigations).values({ owner: "guest:t", title: "t", startQuestion: "q" }).returning({ id: investigations.id });
}, 60_000);

const sameAs = () => db.select().from(edges).where(eq(edges.relationship, "same_as"));
const decisions = () => db.select().from(nearMatchDecisions).where(eq(nearMatchDecisions.investigationId, inv));
const nodeRows = () => db.select().from(nodes);

describe("resolveNearMatch (PGlite, real migrations)", () => {
  it("reject records the rejection and adds no edge", async () => {
    await resolveNearMatch(db, { investigationId: inv, a: A, b: C, decision: "reject", evidenceRefs: [] });
    expect((await decisions()).map((d) => d.decision)).toEqual(["reject"]);
    expect(await sameAs()).toHaveLength(0);
  });

  it("a rejected pair is final: a later confirm throws and changes nothing", async () => {
    await expect(resolveNearMatch(db, { investigationId: inv, a: C, b: A, decision: "confirm", evidenceRefs: [REF] })).rejects.toThrow("Already decided: reject");
    expect(await sameAs()).toHaveLength(0);
    expect((await decisions())[0]?.decision).toBe("reject");
  });

  it("open records the pair and may later become confirm", async () => {
    await resolveNearMatch(db, { investigationId: inv, a: B, b: A, decision: "open", evidenceRefs: [] });
    expect(await sameAs()).toHaveLength(0);
    const before = await nodeRows();
    await resolveNearMatch(db, { investigationId: inv, a: A, b: B, decision: "confirm", evidenceRefs: [REF, REF2] });
    const [edge, ...rest] = await sameAs();
    expect(rest).toHaveLength(0);
    expect(edge).toMatchObject({ relationship: "same_as", tier: "corroborated", sourceIds: [REF, REF2], source: [A, B].sort()[0], target: [A, B].sort()[1] });
    expect(await nodeRows()).toEqual(before); // neither node's identifiers (or anything else) changed
  });

  it("a second confirm for the same pair, in either order, adds no second edge", async () => {
    await resolveNearMatch(db, { investigationId: inv, a: B, b: A, decision: "confirm", evidenceRefs: [REF] });
    expect(await sameAs()).toHaveLength(1);
    expect((await db.select().from(nearMatchDecisions).where(and(eq(nearMatchDecisions.nodeA, A), eq(nearMatchDecisions.nodeB, B)))).length).toBe(1);
  });

  it("a confirmed pair cannot later be rejected", async () => {
    await expect(resolveNearMatch(db, { investigationId: inv, a: A, b: B, decision: "reject", evidenceRefs: [] })).rejects.toThrow("Already decided: confirm");
  });

  it("a display-only confirm records the answer for this investigation and adds no edge (decision 039)", async () => {
    const [{ id: other }] = await db.insert(investigations).values({ owner: "guest:t", title: "t", startQuestion: "q" }).returning({ id: investigations.id });
    const before = (await sameAs()).length;
    await resolveNearMatch(db, { investigationId: other, a: A, b: C, decision: "confirm", evidenceRefs: [REF], displayOnly: true });
    expect((await db.select().from(nearMatchDecisions).where(eq(nearMatchDecisions.investigationId, other))).map((d) => d.decision)).toEqual(["confirm"]);
    expect(await sameAs()).toHaveLength(before);
  });

  it("validates its input", async () => {
    const base = { investigationId: inv, a: A, b: B, decision: "open" as const, evidenceRefs: [] };
    await expect(resolveNearMatch(db, { ...base, b: A })).rejects.toThrow(/different/);
    await expect(resolveNearMatch(db, { ...base, b: "client:99999999" as typeof A })).rejects.toThrow(/No node/);
    await expect(resolveNearMatch(db, { ...base, decision: "merge" as "open" })).rejects.toThrow(/decision/);
    await expect(resolveNearMatch(db, { ...base, evidenceRefs: ["not a ref" as typeof REF] })).rejects.toThrow(/record ref/);
    const D = nodeId("client", "76086");
    await db.insert(nodes).values({ ...NODE_C, id: D, name: "FIVETRAN", identifiers: { client_id: "76086" } });
    await expect(resolveNearMatch(db, { ...base, a: C, b: D, decision: "confirm" })).rejects.toThrow(/at least one/);
    expect((await sameAs())).toHaveLength(1);
  });

  it("two investigations confirming the same pair concurrently leave exactly one same_as edge and two decision rows", async () => {
    const [{ id: x }] = await db.insert(investigations).values({ owner: "guest:x", title: "x", startQuestion: "q" }).returning({ id: investigations.id });
    const [{ id: y }] = await db.insert(investigations).values({ owner: "guest:y", title: "y", startQuestion: "q" }).returning({ id: investigations.id });
    const P = nodeId("client", "11111"), Q = nodeId("client", "22222");
    await db.insert(nodes).values([{ ...NODE_A, id: P, identifiers: { client_id: "11111" } }, { ...NODE_A, id: Q, identifiers: { client_id: "22222" } }]);
    await Promise.all([x, y].map((investigationId) => resolveNearMatch(db, { investigationId, a: P, b: Q, decision: "confirm", evidenceRefs: [REF] })));
    expect((await sameAs()).filter((e) => e.source === P && e.target === Q)).toHaveLength(1);
    const rows = await db.select().from(nearMatchDecisions).where(eq(nearMatchDecisions.nodeA, P));
    expect(rows.map((r) => r.investigationId).sort()).toEqual([x, y].sort());
  });

  it("the database itself refuses a second same_as edge for a pair, but allows other relationships", async () => {
    const row = { source: A, target: B, relationship: "same_as", tier: "corroborated" };
    await expect(db.insert(edges).values(row)).rejects.toThrow();
    await expect(db.insert(edges).values({ ...row, relationship: "hired", tier: "tentative" })).resolves.toBeDefined();
  });
});
