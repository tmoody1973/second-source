// "Outside the filings" is drawn as a tab of a Panel root, and below any other root. Task 23 review M4: a Panel root that fails
// to draw took the section with it, so a failed Panel puts it below again.
import { describe, expect, it } from "vitest";
import { outsideInPanel } from "@/lib/workspace/panel-root";

describe("outsideInPanel", () => {
  it("is true for a Panel root that drew, and false for any other root", () => {
    expect(outsideInPanel('root = Panel("X", [a])\na = TextBlock("t")', [])).toBe(true);
    expect(outsideInPanel('root = Stack([a])', [])).toBe(false);
  });
  it("the last root wins", () => {
    expect(outsideInPanel('root = Stack([a])\nroot = Panel("X", [a])', [])).toBe(true);
  });
  it("is false when the Panel failed to draw, so the section is drawn below (review M4)", () => {
    expect(outsideInPanel('root = Panel("X", [a])', ["Panel"])).toBe(false);
    expect(outsideInPanel('root = Panel("X", [a])', ["StatTile"])).toBe(true);
  });
});
