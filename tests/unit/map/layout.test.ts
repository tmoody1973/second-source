import { describe, expect, it } from "vitest";
import { layout, NODE_HEIGHT, NODE_WIDTH } from "@/lib/map/layout";

const FIRM = "registrant:76855";
const first = [{ id: FIRM }, { id: "client:70592" }, { id: "client:73516" }];
const firstLinks = [{ from: FIRM, to: "client:70592" }, { from: FIRM, to: "client:73516" }];

describe("layout", () => {
  it("runs left to right: a client sits right of the firm that hired it", () => {
    const p = layout(first, firstLinks);
    expect(p.get("client:70592")!.x).toBeGreaterThan(p.get(FIRM)!.x);
  });

  it("adding two nodes leaves earlier positions unchanged", () => {
    const before = layout(first, firstLinks);
    const nodes = [...first, { id: "client:74403" }, { id: "client:74639" }];
    const links = [...firstLinks, { from: FIRM, to: "client:74403" }, { from: "client:70592", to: "client:74639" }];
    const after = layout(nodes, links, before);
    for (const [id, pos] of before) expect(after.get(id)).toEqual(pos);
    expect(after.size).toBe(5);
  });

  it("puts new boxes clear of the placed ones", () => {
    const before = layout(first, firstLinks);
    const after = layout([...first, { id: "client:74403" }], [...firstLinks, { from: FIRM, to: "client:74403" }], before);
    const p = after.get("client:74403")!;
    for (const [id, o] of before) {
      expect(Math.abs(o.x - p.x) >= NODE_WIDTH || Math.abs(o.y - p.y) >= NODE_HEIGHT, id).toBe(true);
    }
  });

  it("ignores a link whose end is not on the map", () => {
    expect(layout(first, [{ from: FIRM, to: "client:999" }]).size).toBe(3);
  });
});
