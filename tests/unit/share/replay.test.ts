import { describe, expect, it } from "vitest";
import { keptEvents, panelOf, replay, savedWeb, type Segment } from "@/lib/share/replay";
import type { StreamEvent } from "@/lib/stream/events";

const map = (text: string): StreamEvent => ({ type: "statements", target: "map", text });
const panel = (text: string): StreamEvent => ({ type: "statements", target: "panel", text });
const N1 = 'n1 = MapNode("bill:119-s-1367", "bill", "S. 1367", null, "ground_truth")';
const N2 = 'n2 = MapNode("client:61115", "organization", "SPOTIFY USA INC", null, "tentative")';
const N3 = 'n3 = MapNode("registrant:1", "lobbying_firm", "A FIRM", null, "tentative")';
const ROOT = "root = Stack([map, panel])";
const P_FIRST = 'panel = Panel("Who lobbied on S. 1367", [t])';
const P_TAP = 'panel = Panel("SPOTIFY USA INC", [t])';

const first: Segment = { kind: "first", nodeId: null, person: "reporter", events: [map(ROOT), map(N1), map(N2), panel(P_FIRST), panel('t = TextBlock("first")')] };
const tapPanel: Segment = { kind: "panel", nodeId: "client:61115", person: "reporter", events: [panel(P_TAP), panel('t = TextBlock("spotify")')] };
const tapMap: Segment = { kind: "tap", nodeId: "client:61115", person: "reporter", events: [map(N3)] };

describe("the saved events a reload or a share replays", () => {
  it("keeps what the screen draws and drops what belonged to the live request", () => {
    const es: StreamEvent[] = [
      map(N1),
      { type: "activity", atMs: 1, id: "a", step: "model", state: "running" },
      { type: "limit", reason: "person_cap", message: "m" },
      { type: "error", message: "e" },
      { type: "no_records", source: "lda" },
      { type: "done" },
    ];
    expect(keptEvents(es).map((e) => e.type)).toEqual(["statements", "no_records"]);
  });

  it("a first answer alone gives its map and its panel, with nothing selected", () => {
    const s = replay([first]);
    expect(s.map).toContain("SPOTIFY USA INC");
    expect(s.panel).toContain("first");
    expect(s.selectedNodeId).toBeNull();
    expect(s.pending).toEqual({ tap: 0, panel: 0 });
    expect(s.code.length).toBe(5);
  });

  it("a tap adds its branch to the map, and the last panel asked for is the one shown, for its box", () => {
    const s = replay([first, tapPanel, tapMap]);
    expect(s.map).toContain("A FIRM");
    expect(s.map).toContain("S. 1367");
    expect(s.panel).toContain("spotify");
    expect(s.panel).not.toContain('"first"');
    expect(s.selectedNodeId).toBe("client:61115");
  });

  it("the panel is drawn for the person it was asked for", () => {
    const s = replay([first, { ...tapPanel, person: "everyone" }]);
    expect(s.panelPerson).toBe("everyone");
    expect(s.person).toBe("everyone");
  });

  it("a box's saved panel can be shown again without touching the map", () => {
    const s = replay([first, tapPanel, tapMap]);
    const back = panelOf([first, tapPanel, tapMap], s, "client:61115");
    expect(back?.panel).toContain("spotify");
    expect(back?.map).toBe(s.map);
    expect(panelOf([first], s, "registrant:1")).toBeNull();
  });
});

describe("a saved copy's web results (Task 27)", () => {
  const coverage = { status: "ok", subject: "ANTHROPIC, PBC", query: "q", results: [], ran: null, savedAt: null };
  const web: Segment = { ...tapPanel, web: [{ type: "web_reply", tool: "web_coverage", args: { nodeId: "client:61115" }, reply: coverage, at: "2026-12-17T20:00:00.000Z" }] };

  it("leave the screen as it was: a web reply draws nothing on the map or the panel", () => {
    expect(replay([first, web])).toEqual(replay([first, tapPanel]));
  });

  it("answer the same press with the saved reply, marked with when it was searched, and make no request", async () => {
    const w = savedWeb([first, web]);
    expect(w.caps).toEqual({ search: true, check: false, said: false });
    expect(w.nodes.has("client:61115")).toBe(true);
    await expect(w.tools.web_coverage!({ nodeId: "client:61115", investigationId: "saved" })).resolves.toEqual({ ...coverage, savedAt: "2026-12-17T20:00:00.000Z" });
  });

  it("refuse a press the link did not save, in words, instead of running anything", async () => {
    const w = savedWeb([first, web]);
    await expect(w.tools.web_coverage!({ nodeId: "client:2" })).rejects.toThrow(/saved copy/);
    expect(w.tools.check_article).toBeUndefined();
  });

  it("the last reply saved for the same press is the one shown", async () => {
    const again: Segment = { ...tapPanel, web: [{ type: "web_reply", tool: "web_coverage", args: { nodeId: "client:61115" }, reply: { ...coverage, status: "none" }, at: "2026-12-17T21:00:00.000Z" }] };
    await expect(savedWeb([first, web, again]).tools.web_coverage!({ nodeId: "client:61115" })).resolves.toMatchObject({ status: "none" });
  });

  it("an article check replayed from the copy carries when it was read, so an old reading is never shown as new (Task 28)", async () => {
    const check = { status: "ok", domain: "cryptobriefing.com", rows: [], checked: null, ran: [], ms: 4100 };
    const read: Segment = { ...tapPanel, web: [{ type: "web_reply", tool: "check_article", args: { nodeId: "client:61115", resultId: "r1" }, reply: check, at: "2026-12-17T20:05:00.000Z" }] };
    await expect(savedWeb([first, read]).tools.check_article!({ nodeId: "client:61115", resultId: "r1" })).resolves.toEqual({ ...check, savedAt: "2026-12-17T20:05:00.000Z" });
  });

  it("a lead's press counts for no box", () => {
    const lead: Segment = { ...tapPanel, web: [{ type: "web_reply", tool: "web_coverage", args: { leadId: "l1" }, reply: coverage, at: "2026-12-17T20:00:00.000Z" }] };
    expect(savedWeb([lead]).nodes.size).toBe(0);
  });
});
