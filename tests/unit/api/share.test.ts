import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { investigationLog, spendDaily } from "@/lib/db/schema";
import { handleInvestigation, handleShareCreate, handleShareDelete } from "@/lib/share/handler";
import { billOf, createShare, readShare, MAX_SHARE_BYTES } from "@/lib/share/store";
import { createInvestigation } from "@/lib/ask/persist";
import { EXAMPLE_OWNER } from "@/lib/examples";
import { guestId } from "@/lib/limits/guest";
import { appendLog } from "@/lib/share/log";
import { easternDay } from "@/lib/limits/spend";
import { GUEST_DAILY_REPLIES } from "@/lib/limits/config";
import type { StreamEvent } from "@/lib/stream/events";
import { REPORTER, reply } from "../map/helpers";
import { events, fakeSession, jar, mapWith, post, seedCache, spentRow } from "./ask-helpers";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await seedCache(db);
}, 60_000);

let n = 0;
const guest = () => `7a1c0d52-8d1e-4f4b-9a57-0d6c2b8e${String(++n).padStart(4, "0")}`;
const FIRST = { kind: "first_answer", person: "reporter", question: "Who lobbied on the NO FAKES Act (S. 1367)?" } as const;

const req = (url: string, method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${url}`, { method, headers: { "content-type": "application/json", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const share = (g: string | undefined, investigationId: unknown) => handleShareCreate(req("/api/share", "POST", { investigationId }), { db, cookies: jar(g) });
const reopen = (g: string | undefined, id: string) => handleInvestigation(id, { db, cookies: jar(g) });

/** A first answer asked by `g`; its investigation id. */
async function asked(g: string): Promise<{ id: string; sent: StreamEvent[] }> {
  const res = await post(db, fakeSession(reply(REPORTER)), FIRST, { cookie: g });
  const sent = await events(res);
  return { id: res.headers.get("x-investigation-id") as string, sent };
}

describe("each request's checked events are saved as it ends", () => {
  it("a first answer saves exactly the statements and notices it sent, without its working list or its end", async () => {
    const g = guest();
    const { id, sent } = await asked(g);
    const res = await reopen(g, id);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { question: string; segments: { kind: string; events: StreamEvent[] }[] };
    expect(body.question).toBe(FIRST.question);
    expect(body.segments.map((s) => s.kind)).toEqual(["first"]);
    const drawn = sent.filter((e) => !["activity", "done", "limit", "error"].includes(e.type));
    expect(body.segments[0]!.events).toEqual(drawn);
    expect(drawn.some((e) => e.type === "statements")).toBe(true);
  });

  it("a panel request saves its box and person", async () => {
    const g = guest();
    const node = "registrant:314237";
    const investigationId = await mapWith(db, [node], g);
    const panel = fakeSession('panel = Panel("A firm", [t])\nt = TextBlock("A record-based sentence.")');
    await events(await post(db, fakeSession(""), { kind: "panel", person: "everyone", investigationId, nodeId: node }, { cookie: g, panelSession: panel }));
    const body = (await (await reopen(g, investigationId)).json()) as { segments: { kind: string; nodeId: string; person: string }[] };
    expect(body.segments).toMatchObject([{ kind: "panel", nodeId: node, person: "everyone" }]);
  });

  it("only the owner can reopen an investigation; anyone else, or a bad id, gets the same 404", async () => {
    const g = guest();
    const { id } = await asked(g);
    expect((await reopen(guest(), id)).status).toBe(404);
    expect((await reopen(undefined, id)).status).toBe(404);
    expect((await reopen(g, "not-a-uuid")).status).toBe(404);
  });
});

describe("POST /api/share", () => {
  it("makes an unguessable link to a frozen copy for the investigation's owner", async () => {
    const g = guest();
    const { id } = await asked(g);
    const a = await share(g, id);
    expect(a.status).toBe(201);
    const { id: shareId, path } = (await a.json()) as { id: string; path: string };
    expect(shareId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(path).toBe(`/s/${shareId}`);
    const b = (await (await share(g, id)).json()) as { id: string };
    expect(b.id).not.toBe(shareId);

    // The copy does not follow later requests.
    await appendLog(db, { investigationId: id, kind: "panel", nodeId: "client:1", person: "reporter", events: [{ type: "no_records", source: "lda" }], startedAt: new Date() });
    const saved = await readShare(db, shareId);
    expect(saved?.snapshot.question).toBe(FIRST.question);
    expect(saved?.snapshot.segments.map((s) => s.kind)).toEqual(["first"]);
    expect(saved?.savedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("the copy holds no guest id, no network key, no spend and no investigation id", async () => {
    const g = guest();
    const { id } = await asked(g);
    // A NearMatch statement carries its investigation's id; the copy must not.
    await appendLog(db, { investigationId: id, kind: "panel", nodeId: "client:1", person: "reporter", events: [{ type: "statements", target: "panel", text: `m = NearMatch("${id}", {nodeId: "client:1", label: "A"}, {nodeId: "client:2", label: "B"}, [], [], "name_only")` }], startedAt: new Date() });
    const { id: shareId } = (await (await share(g, id)).json()) as { id: string };
    const text = JSON.stringify(await readShare(db, shareId));
    expect(text).toContain("NearMatch(");
    expect(text).not.toContain(g);
    expect(text).not.toContain("guest:");
    expect(text).not.toContain("net:");
    expect(text).not.toContain(id);
    expect(text).not.toMatch(/cents|replies/);
  });

  it("refuses anyone but the owner, with the same 404 as no such investigation", async () => {
    const g = guest();
    const { id } = await asked(g);
    expect((await share(guest(), id)).status).toBe(404);
    expect((await share(undefined, id)).status).toBe(404);
    expect((await share(g, "6b0f7a5e-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await share(g, "x")).status).toBe(400);
    expect((await handleShareCreate(new Request("http://localhost/api/share", { method: "POST", body: "{" }), { db, cookies: jar(g) })).status).toBe(400);
  });

  it("counts a reply against the guest's and the network's caps, and refuses past them", async () => {
    const g = guest();
    const { id } = await asked(g);
    const before = (await spentRow(db, `guest:${g}`))!.replies;
    expect((await share(g, id)).status).toBe(201);
    expect((await spentRow(db, `guest:${g}`))!.replies).toBe(before + 1);
    await db.update(spendDaily).set({ replies: GUEST_DAILY_REPLIES }).where((await import("drizzle-orm")).sql`${spendDaily.who} = ${`guest:${g}`} and ${spendDaily.day} = ${easternDay()}`);
    const refused = await share(g, id);
    expect(refused.status).toBe(429);
    expect(((await refused.json()) as { error: string }).error).toMatch(/today's free answers/);
  });

  it("refuses an investigation with nothing saved, and one too large to share", async () => {
    const g = guest();
    const empty = await mapWith(db, ["client:1"], g);
    expect((await share(g, empty)).status).toBe(409);
    const big = await mapWith(db, ["client:2"], g);
    const text = "x".repeat(MAX_SHARE_BYTES);
    await db.insert(investigationLog).values({ investigationId: big, kind: "panel", nodeId: "client:2", person: "reporter", events: [{ type: "statements", target: "panel", text }], startedAt: new Date() });
    expect((await share(g, big)).status).toBe(413);
  });
});

describe("DELETE /api/share/<id>", () => {
  it("only the owner deletes a link; afterwards it opens nothing", async () => {
    const g = guest();
    const { id } = await asked(g);
    const { id: shareId } = (await (await share(g, id)).json()) as { id: string };
    expect((await handleShareDelete(shareId, { db, cookies: jar(guest()) })).status).toBe(404);
    expect(await readShare(db, shareId)).not.toBeNull();
    expect((await handleShareDelete(shareId, { db, cookies: jar(g) })).status).toBe(204);
    expect(await readShare(db, shareId)).toBeNull();
    expect(await readShare(db, "../../etc")).toBeNull();
  });

  it("a saved example's link is owned by EXAMPLE_OWNER, which no guest cookie can become: a forged cookie cannot delete it (decision 065)", async () => {
    // Every owner the app writes is `guest:<uuid>` (a cookie) or `user:<id>` (an account); the example's owner is neither.
    expect(EXAMPLE_OWNER.startsWith("guest:") || EXAMPLE_OWNER.startsWith("user:")).toBe(false);
    for (const forged of [EXAMPLE_OWNER, EXAMPLE_OWNER.slice(EXAMPLE_OWNER.indexOf(":") + 1), `guest:${EXAMPLE_OWNER}`, guest(), "00000000-0000-4000-8000-000000000000"]) {
      expect(`guest:${guestId(jar(forged)).id}`).not.toBe(EXAMPLE_OWNER);
    }
    const investigationId = await createInvestigation(db, EXAMPLE_OWNER, { title: "Saved example", startQuestion: "Saved example", personSetting: "everyone" });
    await appendLog(db, { investigationId, kind: "first", nodeId: null, person: "everyone", events: [{ type: "statements", target: "panel", text: 't = TextBlock("Saved.")\n', by: "app" }], startedAt: new Date() });
    const made = await createShare(db, EXAMPLE_OWNER, investigationId);
    if (made.status !== "ok") throw new Error(made.status);
    for (const forged of [EXAMPLE_OWNER, guest(), "00000000-0000-4000-8000-000000000000", undefined]) {
      expect((await handleShareDelete(made.id, { db, cookies: jar(forged) })).status).toBe(404);
    }
    expect(await readShare(db, made.id)).not.toBeNull();
  });
});

describe("the link preview's bill", () => {
  it("is read from the app-written bill card only, never from a model statement", () => {
    const card = 'bill_card = BillTimeline({label: "S. 1367", congress: 119, title: "NO FAKES Act of 2025", url: "https://www.congress.gov/bill/119th-congress/senate-bill/1367"}, [])';
    const seg = (by?: "app") => ({ kind: "first" as const, nodeId: null, person: "reporter" as const, events: [{ type: "statements" as const, target: "panel" as const, text: card, ...(by ? { by } : {}) }] });
    expect(billOf([seg("app")])).toEqual({ label: "S. 1367", title: "NO FAKES Act of 2025" });
    expect(billOf([seg()])).toBeNull();
  });
});
