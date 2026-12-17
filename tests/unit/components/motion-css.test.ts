// Task 24b: the draw-in is CSS only, and prefers-reduced-motion turns every part of it off.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("app/globals.css", "utf8");

describe("draw-in CSS", () => {
  it("defines the three draw-in classes and turns them off for reduced motion", () => {
    for (const c of ["map-box-in", "map-line-draw", "map-line-fade"]) expect(css).toContain(`.${c}`);
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(/\.map-box-in[\s\S]*\.map-line-draw[\s\S]*\.map-line-fade[\s\S]*animation: none/);
  });

  it("boxes glide to a new place and lines hide meanwhile, and reduced motion turns both off", () => {
    expect(css).toMatch(/\.react-flow__node\s*{[^}]*transition: transform/);
    expect(css).toMatch(/\.map-settling \.react-flow__edge,\s*\.map-settling \.react-flow__edgelabel-renderer\s*{[^}]*animation: map-settle/); // squares too
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(/\.react-flow__node[^}]*transition: none/);
    expect(reduced).toMatch(/\.map-settling \.react-flow__edge[^}]*animation: none/);
  });

  it("the expanded panel eases in, and reduced motion turns it off (Task 23)", () => {
    expect(css).toMatch(/\.panel-expand-in\s*{[^}]*animation: panel-expand/);
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(/\.panel-expand-in[\s\S]*animation: none/);
  });

  it("the bill card's step detail fades in when a step opens, and reduced motion turns it off", () => {
    expect(css).toMatch(/\.bill-step-in\s*{[^}]*animation: bill-step/);
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(/\.bill-step-in[\s\S]*animation: none/);
  });
});
