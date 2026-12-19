// The NDJSON streams the workspace e2e replays (tests/e2e/workspace.spec.ts). Each is what /api/ask or /api/tap sends for a
// recorded Phase 0 reply, run through the real pipeline with a fake model and an in-memory database: no network, no model.
// The committed files must match what the pipeline sends today; UPDATE_STREAMS=1 rewrites them.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { createInvestigation, persistMap } from "@/lib/ask/persist";
import { handleTap } from "@/lib/tap/handler";
import { decodeEvents, encodeEvent, type StreamEvent } from "@/lib/stream/events";
import { runHuntsTool } from "@/lib/agent/lead-tools";
import type { SessionFn } from "@/lib/ask/session";
import { leadIdsFor } from "@/lib/agent/lead-tools";
import { panelSession, type PanelChat } from "@/lib/ask/panel-session";
import { nodeRecords } from "@/lib/map/tap-context";
import { literal } from "@/lib/openui/literal";
import { factRows } from "@/lib/panel/rows";
import { panelFigures } from "@/lib/panel/statements";
import { chunked, GEMINI_DEEPER, GEMINI_TAP, nodeIdsOf, REPORTER, reply } from "../map/helpers";
import { events, fakeSession, GUEST, jar, post, seedCache } from "../api/ask-helpers";
import { citedUuids } from "../../../scripts/fixtures/convert-panel";

const DIR = "tests/fixtures/streams";
// No Autofix in a replay: a repair would put words in the panel that no recorded reply wrote.
const noRepair = { calls: [], fn: async (): Promise<string> => { throw new Error("no repair in a replay"); } };
let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await seedCache(db);
}, 240_000);

/** done's timings are wall-clock; they are fixed so the file is stable. */
const stable = (es: StreamEvent[]): string =>
  es.map((e) => encodeEvent(e.type === "done" ? { type: "done", timings: { firstStatementsMs: 1, totalMs: 2 } } : e)).join("");

function compare(name: string, es: StreamEvent[]): void {
  const path = `${DIR}/${name}.ndjson`;
  const text = stable(es);
  if (process.env.UPDATE_STREAMS === "1" || !existsSync(path)) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(path, text);
  }
  expect(readFileSync(path, "utf8")).toBe(text);
}

/**
 * The recorded reply, after the run_hunts call a Phase 1 agent makes over the filings the reply cites (finding 3): the hunts
 * save their leads and the route hears the call, so a LeadCard naming one of those leads is the server's, not the model's.
 */
const huntingSession = (text: string): SessionFn =>
  async function* (req) {
    const uuids = citedUuids(text);
    await runHuntsTool(db, uuids);
    req.onHunts("fixture-run-hunts", uuids);
    yield* fakeSession(text)(req);
  };

async function savedInvestigation(): Promise<string> {
  const id = await createInvestigation(db, `guest:${GUEST}`, { title: "t", startQuestion: "q", personSetting: "reporter" });
  const ids = nodeIdsOf(reply(REPORTER));
  const kind = (i: string) => (i.startsWith("registrant:") ? "lobbying_firm" : "organization");
  await persistMap(db, id, ids.map((i) => ({ id: i, kind: kind(i) as "organization", label: i, tier: "ground_truth" as const })), []);
  return id;
}

/**
 * Task 23's panel: the real panel session (decision 020/021), so the server's figure statements and the rows behind them come
 * first; the fake model writes only what a model writes there, a root over those names, the leads the hunts raised and a
 * Sources section of the filings, each card holding nothing but what the filing says (its type and posting date).
 */
async function figuresReply(nodeId: string): Promise<string> {
  const { records } = await nodeRecords(db, nodeId);
  const rows = factRows(records);
  // The server's own root names its sections; the model's root keeps them, in order, and adds its leads and sources.
  const head = /^root = Panel\(("(?:[^"\\]|\\.)*"), \[([^\]]*)\]/m.exec(panelFigures(nodeId, rows)?.text ?? "");
  if (!head) throw new Error(`no figures for ${nodeId}`);
  await runHuntsTool(db, records.map((r) => r.nativeId)); // the panel session runs them again; this only reads their lead ids
  const leads = [...(await leadIdsFor(db, records.map((r) => r.nativeId)))].slice(0, 2);
  const cards = rows.slice(0, 3);
  return [
    `panel = Panel(${head[1]}, [${[head[2], ...leads.map((_, i) => `lead_${i + 1}`), "sources"].join(", ")}], "Lobbying firm")`,
    ...leads.map((id, i) => `lead_${i + 1} = LeadCard(${literal(id)}, "Lead", "Pattern", [], "open", [])`),
    `sources = Section("Sources", "The filings this panel counts from.", [${cards.map((_, i) => `f${i + 1}`).join(", ")}])`,
    ...cards.map((r, i) => `f${i + 1} = FilingCard(${literal(r.ref)}, ${literal([{ label: "Filing", value: r.typeWords }, { label: "Posted", value: r.date ?? "No date on the filing" }])})`),
  ].join("\n");
}
const replyChat = (text: string): PanelChat => () => chunked(text, 40);

describe("recorded workspace streams", () => {
  it("first answer (the reporter fixture)", async () => {
    const res = await post(db, huntingSession(reply(REPORTER)), { kind: "first_answer", person: "reporter", question: "Who started lobbying on AI bills this year?" }, { repair: noRepair });
    const es = await events(res);
    expect(es.some((e) => e.type === "statements" && e.target === "map")).toBe(true);
    compare("first-answer", es);
  });

  it("tap on INVARIANT LLC (the Gemini tap fixture)", async () => {
    const id = await savedInvestigation();
    const res = await handleTap(
      new Request("http://localhost/api/tap", { method: "POST", body: JSON.stringify({ person: "reporter", investigationId: id, nodeId: "registrant:314237" }) }),
      { db, cookies: jar(GUEST), chat: () => chunked(reply(GEMINI_TAP), 40) },
    );
    const es = await events(res);
    expect(es.some((e) => e.type === "statements" && e.target === "map")).toBe(true);
    compare("tap-invariant", es);
  });

  it("panel for INVARIANT LLC (the Gemini deeper fixture)", async () => {
    const id = await savedInvestigation();
    const res = await post(db, huntingSession(reply(GEMINI_DEEPER)), { kind: "panel", person: "reporter", investigationId: id, nodeId: "registrant:314237" }, { repair: noRepair });
    const es = await events(res);
    expect(es.some((e) => e.type === "statements" && e.target === "panel")).toBe(true);
    compare("panel-invariant", es);
  });

  it("panel for HOGAN LOVELLS through the panel session: the server's figures and rows, then a reply for every tab (Task 23)", async () => {
    const id = await savedInvestigation();
    const nodeId = "registrant:18422";
    const res = await post(db, huntingSession(""), { kind: "panel", person: "reporter", investigationId: id, nodeId }, { repair: noRepair, panelSession: panelSession(db, replyChat(await figuresReply(nodeId))) });
    const es = await events(res);
    expect(es.filter((e) => e.type === "panel_rows")).toHaveLength(1);
    expect(es.some((e) => e.type === "statements" && /^lead_1 = LeadCard\("[0-9a-f-]{36}"/.test(e.text))).toBe(true);
    compare("panel-hogan-figures", es);
  });
});

describe("the committed workspace streams show real components (finding 3)", () => {
  const FILES = ["first-answer", "tap-invariant", "panel-invariant", "panel-hogan-figures"] as const;
  const read = (name: string): StreamEvent[] => decodeEvents(readFileSync(`${DIR}/${name}.ndjson`, "utf8"), "").events;
  const drops = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statement_dropped" ? [e] : []));

  it.each(FILES)("%s: no panel statement is dropped as invalid_props", (name) => {
    expect(drops(read(name)).filter((d) => d.reason === "invalid_props")).toEqual([]);
  });

  it.each(FILES)("%s: no statement is reported dropped twice", (name) => {
    const names = drops(read(name)).map((d) => d.name);
    expect(names).toEqual([...new Set(names)]);
  });

  it("the first answer's LeadCard and CheckSteps are the server's, built from a lead the hunts raised (rule 6)", () => {
    const panel = read("first-answer").flatMap((e) => (e.type === "statements" && e.target === "panel" ? [e.text] : []));
    expect(panel.some((t) => /^lead = LeadCard\("[0-9a-f-]{36}"/.test(t))).toBe(true);
    expect(panel.some((t) => /^checks = CheckSteps\("[0-9a-f-]{36}"/.test(t))).toBe(true);
    expect(panel.filter((t) => /^f\d = FilingCard\("lda:/.test(t))).toHaveLength(5);
  });
});
