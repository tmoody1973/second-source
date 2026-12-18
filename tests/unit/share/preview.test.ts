// Task 30b item 8: a shared link's preview picture draws the saved map itself, from the saved events only.
import { describe, expect, it } from "vitest";
import { previewCounts, previewMap } from "@/lib/share/preview";
import type { Segment } from "@/lib/share/replay";
import type { StreamEvent } from "@/lib/stream/events";

const map = (text: string): StreamEvent => ({ type: "statements", target: "map", text });
const F1 = "lda:0200656a-c22b-464c-a506-6fe1932e4dde";
const first: Segment = {
  kind: "first", nodeId: null, person: "reporter",
  events: [
    map('n1 = MapNode("registrant:76855", "lobbying_firm", "CONTINENTAL STRATEGY, LLC", null, "ground_truth")'),
    map('n2 = MapNode("client:1", "organization", "ANTHROPIC, PBC", null, "ground_truth")'),
    map('n3 = MapNode("client:2", "organization", "OTHER CO", null, "tentative")'),
    map(`l1 = MapLink("registrant:76855", "client:1", "hired", "${F1}", "ground_truth")`),
    map(`l2 = MapLink("registrant:76855", "client:2", "hired", "${F1}", "tentative")`),
  ],
};

describe("previewMap", () => {
  it("draws every saved box with its own name, and each line solid or dashed as on screen, from the top-left corner", () => {
    const m = previewMap([first]);
    expect(m.boxes.map((b) => b.label).sort()).toEqual(["ANTHROPIC, PBC", "CONTINENTAL STRATEGY, LLC", "OTHER CO"]);
    expect(Math.min(...m.boxes.map((b) => b.x))).toBe(0);
    expect(Math.min(...m.boxes.map((b) => b.y))).toBe(0);
    expect(m.lines.map((l) => l.solid).sort()).toEqual([false, true]);
    expect(m.lines.every((l) => /^M-?\d/.test(l.d))).toBe(true);
    expect(m.width).toBeGreaterThan(0);
    expect(previewCounts(m)).toBe("3 boxes · 1 solid line, each one filed record · 1 dashed line, not yet checked");
  });

  it("a saved map with nothing on it draws nothing and says so", () => {
    const m = previewMap([{ kind: "first", nodeId: null, person: "reporter", events: [] }]);
    expect(m).toEqual({ boxes: [], lines: [], width: 0, height: 0, solid: 0, dashed: 0 });
    expect(previewCounts(m)).toBe("No records found: nothing was drawn on this map.");
  });
});
