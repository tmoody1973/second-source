// Task 32b: "Walk me through this" reads a finished investigation's own checked records: the solid lda.gov lines and the facts
// the server stamped on them, the bill card the server wrote, the boxes left off and the search's own cut. Real records: the
// NO FAKES first answer as the live server drew it (2026-12-17), and S. 1367's Congress.gov record.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { billCard } from "@/lib/bill/card";
import { investigationInput, readBillCard, walkBillOf } from "@/lib/learn/from-map";
import { walkStory } from "@/lib/learn/walk";
import { billCardStatement } from "@/lib/panel/statements";
import { getBill, type CongressBill } from "@/lib/sources/congress";
import type { StreamEvent } from "@/lib/stream/events";
import { applyEvent, initialState, type InvestigationState } from "@/lib/workspace/investigation";

const TODAY = "2026-12-17";
const PRINT = /^https:\/\/lda\.gov\/filings\/public\/filing\/[0-9a-f-]{36}\/print\/$/;
const live = readFileSync("tests/fixtures/maps/nofakes-live.ndjson", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as StreamEvent);
const stateOf = (events: readonly StreamEvent[]): InvestigationState => events.reduce(applyEvent, initialState());

const route = (rec: Record<string, unknown>) => async (u: URL | RequestInfo) => {
  const p = new URL(String(u)).pathname;
  const part = p.endsWith("/actions") ? rec.actions : p.endsWith("/cosponsors") ? rec.cosponsors : p.endsWith("/committees") ? rec.committees : p.endsWith("/summaries") ? rec.summaries : p.endsWith("/titles") ? { titles: [], pagination: { count: 0 } } : rec.bill;
  return new Response(JSON.stringify(part));
};
async function s1367(): Promise<CongressBill> {
  const r = await getBill({ congress: 119, type: "s", number: 1367 }, { fetchImpl: route(JSON.parse(readFileSync("tests/fixtures/congress/s1367-119.json", "utf8"))) as typeof fetch });
  if (r.status !== "ok") throw new Error("expected ok");
  return r.rows[0] as CongressBill;
}
beforeEach(() => vi.stubEnv("CONGRESS_API_KEY", "test-key-not-real"));

describe("the NO FAKES map as the live answer drew it", () => {
  const story = walkStory(investigationInput(stateOf(live), { today: TODAY, question: "Who newly lobbied on the NO FAKES Act in 2025?" }));

  it("follows S. 1367 and counts only the solid lines' forms that name it, saying they are the map's", () => {
    expect(story.bill?.label).toBe("S. 1367");
    expect(story.heading).toBe("S. 1367 (119th Congress)"); // no card was sent: the number alone, never the model's label
    expect(story.count.names).toBe(5);
    expect(story.count.forms).toBe(5);
    expect(story.ask).toBe("How many companies and groups on this map lobbied on it?");
    expect(story.count.shown).toMatch(/^These are the forms drawn on this map/);
  });

  it("follows the hired firm with the largest filed amount, in the Task 31 template, with its form", () => {
    expect(story.thread?.sentence).toBe("NVG, LLC, a lobbying firm, reported that GETTY IMAGES INC. paid it $40,000 for lobbying from April to June 2025.");
    expect(story.thread?.url).toBe("https://lda.gov/filings/public/filing/77ee8648-8f05-43c9-b9ed-855af4df5f4b/print/");
    expect(story.inHouse?.name).toBe("PINTEREST, INC."); // its own line's filing is self-filed
  });

  it("links every name to its own form and buttons that are not fixed", () => {
    for (const u of [story.count.source, ...story.featured.map((f) => f.url), story.inHouse?.url, story.thread?.url]) expect(u).toMatch(PRINT);
    expect(story.guesses.map((g) => g.value)).toEqual([1, 5, 20]);
  });
});

describe("with the server's bill card, the search's cut and boxes left off", () => {
  it("names the bill from its record, says how many of how many, and what was left off", async () => {
    const card = billCard({ nodeId: "bill:s1367-119", result: { status: "ok", bill: await s1367(), fetchedAt: "2026-12-17T10:00:00.000Z" }, lobbying: { status: "ok", rows: [], searched: ['"S. 1367"'] }, today: TODAY });
    const withCount = { ...card, lobbying: { quarters: [], noQuarter: 0, counted: 277, searched: ['"S. 1367"'] } };
    const text = billCardStatement(withCount);
    expect(readBillCard(text)?.bill.title).toBe("NO FAKES Act of 2025");
    const extra: StreamEvent[] = [
      { type: "statements", target: "panel", text: `${text}\n` },
      { type: "node_capped", nodeId: "client:1" },
      { type: "node_capped", nodeId: "client:2" },
    ];
    const story = walkStory(investigationInput(stateOf([...live, ...extra]), { today: TODAY }));
    expect(story.heading).toBe("S. 1367: NO FAKES Act of 2025");
    expect(story.bill?.summary).toMatch(/^This bill creates a federal intellectual property right/);
    expect(story.bill?.line).toBe('S. 1367 is a bill in the 119th Congress titled "NO FAKES Act of 2025". A proposed law. Not passed yet.');
    expect(story.bill?.latestAction).toMatch(/^April 9, 2025: “Read twice and referred to the Committee on the Judiciary/);
    expect(story.count.shown).toBe("These are 5 of the 277 forms on record that name S. 1367, so more organizations may have lobbied on it. 2 more boxes were left off the map.");
  });

  it("dates the bill's check by the day in Washington, not in UTC", async () => {
    const card = billCard({ nodeId: "bill:s1367-119", result: { status: "ok", bill: await s1367(), fetchedAt: "2026-12-18T00:50:00.000Z" }, lobbying: { status: "ok", rows: [], searched: [] }, today: TODAY });
    expect(walkBillOf(card, "bill:s1367-119")?.read).toBe("2026-12-17");
  });
});

describe("missing pieces read from the map", () => {
  it("no lobbying form at all: a map of FEC lines only is said to show none, and draws nothing", () => {
    const fec = 'n1 = MapNode("fec_committee:C001", "fec_committee", "A COMMITTEE", null, "ground_truth")\nn2 = MapNode("member:A000001", "member", "A MEMBER", null, "ground_truth")\nl1 = MapLink("fec_committee:C001", "member:A000001", "gave_to", "fec:SA11AI.1", "ground_truth")';
    const story = walkStory(investigationInput(stateOf(fec.split("\n").map((text) => ({ type: "statements", target: "map", text: `${text}\n` }) as StreamEvent)), { today: TODAY }));
    expect(story.empty).toMatch(/^This map shows no lobbying forms/);
    expect(story.thread).toBeNull();
  });
  it("a source that did not answer is said so, never 'no records'", () => {
    const story = walkStory(investigationInput(stateOf([{ type: "could_not_check", source: "lda" }]), { today: TODAY }));
    expect(story.empty).toMatch(/^Could not check/);
  });
  it("an empty answer is no records found", () => {
    const story = walkStory(investigationInput(stateOf([{ type: "no_records", source: "lda" }]), { today: TODAY, question: "Who lobbied on widgets?" }));
    expect(story.empty).toMatch(/^No records found\./);
    expect(story.heading).toBe("Your question: “Who lobbied on widgets?”");
  });
  it("the search's own first N returned is said", () => {
    const s = stateOf(live);
    const work = { question: "q", t0: 0, phase: "done" as const, entries: [{ id: "t", step: "search_lobbying" as const, state: "done" as const, source: "lda" as const, count: 41, truncated: true, startMs: 0, endMs: 1, first: false }], boxes: 0, mapStartMs: null, panelStartMs: null, endMs: 1, serverMs: null };
    const story = walkStory(investigationInput({ ...s, work } as InvestigationState, { today: TODAY }));
    expect(story.count.shown).toMatch(/^The search sent back only its first 41 forms/);
  });
  it("a search lda.gov was too busy to finish says part was read, not that it sent back its first ones (the CHIPS run)", () => {
    const s = stateOf(live);
    const work = { question: "q", t0: 0, phase: "done" as const, entries: [{ id: "t", step: "search_lobbying" as const, state: "done" as const, source: "lda" as const, count: 41, truncated: true, busy: true, startMs: 0, endMs: 1, first: false }], boxes: 0, mapStartMs: null, panelStartMs: null, endMs: 1, serverMs: null };
    const story = walkStory(investigationInput({ ...s, work } as InvestigationState, { today: TODAY }));
    expect(story.count.shown).toMatch(/^lda\.gov was busy, so the app read only part of the search results/);
    expect(story.count.shown).not.toMatch(/first 41/);
  });
});
