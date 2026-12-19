import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// One breakpoint, one unit. Tailwind's max-md is `width < 48rem`; rem in a media query follows the browser's default font size,
// so a px breakpoint in JS drifts from the CSS at a larger font (a 900 px window at 20 px: CSS says phone, JS said desktop).
const css = readFileSync("app/globals.css", "utf8");
const snap = readFileSync("lib/workspace/sheet-snap.ts", "utf8");
const presenter = readFileSync("app/presenter/route.ts", "utf8");

describe("the phone breakpoint is one rem value in JS and CSS", () => {
  it.each([
    ["app/globals.css", css],
    ["lib/workspace/sheet-snap.ts", snap],
    ["app/presenter/route.ts", presenter],
  ])("%s uses 48rem and no 767px", (_n, text) => {
    expect(text).toContain("48rem");
    expect(text).not.toMatch(/767\s*px/);
  });
});
