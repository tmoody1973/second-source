// I1 (Task 19 fix round 2): past the readable zoom the map shows the tapped box and its new branch, and keeps the tapped box in view.
import { describe, expect, it } from "vitest";
import { branchView, FIT_PAD, READABLE_ZOOM, streamStartView } from "@/lib/map/fit";

const W = 960;
const H = 789;
const box = (x: number, y: number) => ({ x, y, width: 200, height: 72 });
const screenTop = (y: number, v: { y: number; zoom: number }) => y * v.zoom + v.y;

describe("branchView", () => {
  it("never zooms below the readable zoom", () => {
    expect(branchView({ x: 0, y: 0, width: 5000, height: 5000 }, null, W, H).zoom).toBe(READABLE_ZOOM);
  });

  it("shows all of a branch that fits, inside the padded canvas", () => {
    const v = branchView({ x: 0, y: 0, width: 400, height: 300 }, null, W, H);
    expect(v.zoom).toBeGreaterThanOrEqual(READABLE_ZOOM);
    expect(screenTop(0, v)).toBeGreaterThanOrEqual(FIT_PAD.top);
    expect(screenTop(300, v)).toBeLessThanOrEqual(H - FIT_PAD.bottom);
  });

  // T30a: a tapped bill with one new box was framed at 1.6x, so the boxes jumped in size and the rest of the map left the screen.
  it("never enlarges a small branch past the reading zoom", () => {
    expect(branchView({ x: 0, y: 0, width: 400, height: 300 }, box(0, 0), W, H).zoom).toBe(READABLE_ZOOM);
  });

  it("keeps a tapped box at the top of a tall branch in view", () => {
    const tapped = box(0, 0);
    const v = branchView({ x: 0, y: 0, width: 496, height: 888 }, tapped, W, H);
    expect(v.zoom).toBe(READABLE_ZOOM);
    expect(screenTop(0, v)).toBeGreaterThanOrEqual(FIT_PAD.top - 0.5);
  });

  // T30a: a first answer too big for a 1024 screen was centred, so its subject, the top-left box, sat above the canvas.
  it("with no tapped box, a map too big to fit keeps its top-left corner, where the subject is, in view", () => {
    const v = branchView({ x: 0, y: 0, width: 1200, height: 1400 }, null, 600, 500);
    expect(v.zoom).toBe(READABLE_ZOOM);
    expect(screenTop(0, v)).toBeGreaterThanOrEqual(FIT_PAD.top - 0.5);
    expect(0 * v.zoom + v.x).toBeGreaterThanOrEqual(FIT_PAD.left - 0.5);
  });

  it("keeps a tapped box at the bottom of a tall branch in view", () => {
    const tapped = box(0, 816);
    const v = branchView({ x: 0, y: 0, width: 496, height: 888 }, tapped, W, H);
    expect(screenTop(888, v)).toBeLessThanOrEqual(H - FIT_PAD.bottom + 0.5);
  });
});

describe("streamStartView (task 24b)", () => {
  it("holds a first answer at reading zoom with the layout's top-left in the padded corner, where its columns start", () => {
    expect(streamStartView()).toEqual({ x: FIT_PAD.left, y: FIT_PAD.top, zoom: READABLE_ZOOM });
  });
});
