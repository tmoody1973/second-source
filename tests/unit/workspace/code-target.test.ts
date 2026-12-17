// Streaming wave, item 2: each line in "Show the code" points at the piece it drew. A panel statement's piece carries its
// statement name (data-openui-source, set by the Panel and Section wrappers); a map box carries its node id; a line on the map
// lights the two boxes it joins; the Panel and MapCanvas statements light the whole panel or the whole map.
import { describe, expect, it } from "vitest";
import { codeTarget } from "@/lib/workspace/code-target";

describe("the piece a code line drew", () => {
  it("panel statements: the piece by its statement name; the Panel head is the whole panel", () => {
    expect(codeTarget({ target: "panel", text: 'bill_card = BillTimeline({label: "S. 1367"})\n' })).toBe('[data-openui-source="bill_card"]');
    expect(codeTarget({ target: "panel", text: 'panel = Panel("S. 1367", [bill_card, t])\n' })).toBe('[data-testid="panel-scroll"]');
  });

  it("map statements: a box by its node id, a line by the two boxes it joins, the canvas as the whole map", () => {
    expect(codeTarget({ target: "map", text: 'n1 = MapNode("client:155665", "organization", "RIAA", null, "tentative")' })).toBe('[data-node-id="client:155665"]');
    expect(codeTarget({ target: "map", text: 'l1 = MapLink("registrant:48827", "client:155665", "hired", "lda:x", "tentative", null, null, "2026-04-20")' })).toBe('[data-node-id="registrant:48827"], [data-node-id="client:155665"]');
    expect(codeTarget({ target: "map", text: "map = MapCanvas([n1], [l1])" })).toBe('section[aria-label="Map"]');
  });

  it("several statements in one chunk point at the first; a quote in an id cannot break out of the selector", () => {
    expect(codeTarget({ target: "map", text: 'n1 = MapNode("a\\"]b", "organization", "X", null, "tentative")\nn2 = MapNode("c", "organization", "Y", null, "tentative")' })).toBe('[data-node-id="a\\"]b"]');
    expect(codeTarget({ target: "panel", text: "not a statement" })).toBeNull();
  });
});
