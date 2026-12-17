import { describe, expect, it } from "vitest";
import { keptEvents, panelOf, replay, type Segment } from "@/lib/share/replay";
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
