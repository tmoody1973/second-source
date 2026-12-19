// Phone plan Task 2: the bottom sheet's snap rules, as pure maths (lib/workspace/sheet-snap.ts).
import { describe, expect, it } from "vitest";
import { BOX_H } from "@/lib/map/layout";
import { FIT_PAD } from "@/lib/map/fit";
import { FLICK_PX_PER_MS, LANDSCAPE_QUERY, MAP_KEEP_PX, PHONE_QUERY, SHEET_PEEK_CSS, lowerSnap, nextSnap, settle, snapHeights, type Snap } from "@/lib/workspace/sheet-snap";

// A 390 by 844 phone: about 700 px under the top bar, a 90 px peek (56 px handle plus a 34 px home bar).
const H = snapHeights(700, 90);

describe("nextSnap (the handle button)", () => {
  it("cycles peek, half, full, peek", () => {
    expect(nextSnap("peek", false)).toBe("half");
    expect(nextSnap("half", false)).toBe("full");
    expect(nextSnap("full", false)).toBe("peek");
  });
  it("skips half on a landscape phone", () => {
    expect(nextSnap("peek", true)).toBe("full");
    expect(nextSnap("full", true)).toBe("peek");
    expect(nextSnap("half", true)).toBe("full");
  });
});

describe("lowerSnap (Escape)", () => {
  it("goes one step down and stays at peek", () => {
    expect(lowerSnap("full", false)).toBe("half");
    expect(lowerSnap("half", false)).toBe("peek");
    expect(lowerSnap("peek", false)).toBe("peek");
    expect(lowerSnap("full", true)).toBe("peek");
  });
});

describe("snapHeights", () => {
  it("peek is the measured strip, half is half the area, full is all of it", () => {
    expect(H).toEqual({ peek: 90, half: 350, full: 700 });
  });
  it("half never drops below peek on a very short area", () => {
    expect(snapHeights(120, 90).half).toBe(90);
  });
  it("half leaves the map a strip it must keep (its top edge plus one box) when half the area would cover it", () => {
    expect(snapHeights(700, 90, 450)).toEqual({ peek: 90, half: 250, full: 700 }); // 700 - 450, not 350
    expect(snapHeights(700, 90, 200).half).toBe(350); // room enough: half is half
    expect(snapHeights(700, 90, 680).half).toBe(90); // never below peek
  });
});

it("the strip kept for the map holds one box and its fit padding", () => {
  expect(MAP_KEEP_PX).toBe(BOX_H + FIT_PAD.top + FIT_PAD.bottom);
});

describe("settle (releasing a drag)", () => {
  const slow = 0;
  it("stays put on a tiny slow drag", () => {
    for (const s of ["peek", "half", "full"] as Snap[]) expect(settle(10, slow, s, H)).toBe(s);
  });
  it("picks the nearest snap by where the sheet ends up", () => {
    expect(settle(-200, slow, "peek", H)).toBe("half"); // 290 visible: nearer half (350) than peek (90)
    expect(settle(-100, slow, "peek", H)).toBe("peek"); // 190 visible: nearer peek
    expect(settle(-500, slow, "peek", H)).toBe("full");
    expect(settle(300, slow, "full", H)).toBe("half");
    expect(settle(600, slow, "full", H)).toBe("peek");
  });
  it("a fast flick goes one step further in its direction", () => {
    const up = -(FLICK_PX_PER_MS + 0.1);
    const down = FLICK_PX_PER_MS + 0.1;
    expect(settle(-30, up, "peek", H)).toBe("half"); // nearest is peek, the flick lifts it one more
    expect(settle(-200, up, "peek", H)).toBe("full"); // nearest is half, one more is full
    expect(settle(30, down, "full", H)).toBe("half");
    expect(settle(200, down, "half", H)).toBe("peek");
  });
  it("never goes past either end", () => {
    expect(settle(-600, -5, "peek", H)).toBe("full");
    expect(settle(-50, -5, "full", H)).toBe("full");
    expect(settle(600, 5, "full", H)).toBe("peek");
    expect(settle(20, 5, "peek", H)).toBe("peek");
  });
  it("on a landscape phone there is no half to land on", () => {
    expect(settle(-260, slow, "peek", H, true)).toBe("peek"); // 350 visible: half is gone, peek (90) and full (700) remain
    expect(settle(-320, slow, "peek", H, true)).toBe("full"); // 410 visible: nearer full (700) than peek (90)
    expect(settle(-30, -(FLICK_PX_PER_MS + 0.1), "peek", H, true)).toBe("full");
    expect(settle(30, FLICK_PX_PER_MS + 0.1, "full", H, true)).toBe("peek");
  });
});

describe("units that follow the browser's font size", () => {
  it("the peek strip is rem like the handle's h-14, never px", () => {
    expect(SHEET_PEEK_CSS).toBe("calc(3.5rem + env(safe-area-inset-bottom))");
  });
  it("sideways needs a touch screen as well as a short one, in the layout test and the landscape test alike", () => {
    expect(LANDSCAPE_QUERY).toBe("(max-height: 500px) and (pointer: coarse)");
    expect(PHONE_QUERY).toBe(`(width < 48rem), ${LANDSCAPE_QUERY}`);
  });
});
