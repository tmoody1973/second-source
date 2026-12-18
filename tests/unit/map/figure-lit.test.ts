// Task 30b item 6: a figure lights only the solid lines its own filings back, and the boxes they join.
import { describe, expect, it } from "vitest";
import type { LinkView, NodeView } from "@/lib/map/display";
import { figureLine, figureLit } from "@/lib/map/figure-lit";
import { mapScene } from "@/lib/map/layout";

const node = (id: string, kind: string): NodeView => ({ id, kind, label: id, tier: "tentative" });
const F1 = "lda:00000000-0000-0000-0000-000000000001";
const F2 = "lda:00000000-0000-0000-0000-000000000002";
const F3 = "lda:00000000-0000-0000-0000-000000000003";
const nodes = [node("registrant:1", "lobbying_firm"), node("client:1", "organization"), node("client:2", "organization"), node("client:3", "organization")];
const links: LinkView[] = [
  { from: "registrant:1", to: "client:1", relationship: "hired", recordRef: F1, tier: "ground_truth" },
  { from: "registrant:1", to: "client:2", relationship: "hired", recordRef: F2, tier: "ground_truth" },
  // dashed: the same filing named, but not checked, so it is never lit
  { from: "registrant:1", to: "client:3", relationship: "hired", recordRef: F1, tier: "tentative" },
];

describe("figureLit", () => {
  it("lights the solid lines on the figure's filings and the boxes they join, nothing else", () => {
    const scene = mapScene(nodes, links);
    const lit = figureLit(scene, [F1, F3]);
    expect([...lit.boxes].sort()).toEqual(["client:1", "registrant:1"]);
    expect(lit.lines.size).toBe(1);
    expect(lit).toMatchObject({ drawn: 1, filings: 2 });
    expect(figureLine(lit, "$740,000, Reported income and expenses", false)).toBe(
      "Shown on the map: 1 of the 2 filings behind $740,000, Reported income and expenses, as 1 line joining 2 boxes. Esc clears.",
    );
  });

  it("a figure none of whose filings is drawn lights nothing, and says so", () => {
    const lit = figureLit(mapScene(nodes, links), [F3]);
    expect(lit.lines.size + lit.boxes.size).toBe(0);
    expect(figureLine(lit, "7 forms", true)).toBe("The 1 form behind 7 forms is not drawn on this map.");
  });

  it("every filing drawn reads All", () => {
    expect(figureLine(figureLit(mapScene(nodes, links), [F1, F2]), "x", false)).toBe("Shown on the map: All 2 filings behind x, as 2 lines joining 3 boxes. Esc clears.");
  });
});
