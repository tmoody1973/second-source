import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");

// Seven design tokens, verbatim from docs/design/DESIGN.md.
const TOKENS: Record<string, string> = {
  ground: "#0E0E0B",
  panel: "#171712",
  bone: "#E9E6DC",
  mute: "#A9A69A",
  rule: "#4A483F",
  dim: "#6E6C62",
  coral: "#F0705A",
};

describe("design tokens in app/globals.css", () => {
  for (const [name, hex] of Object.entries(TOKENS)) {
    it(`declares --${name}: ${hex} exactly once`, () => {
      const re = new RegExp(`--${name}:\\s*${hex}\\s*;`, "gi");
      expect(css.match(re)?.length).toBe(1);
    });
  }

  it("declares --on-light as the dark panel colour", () => {
    expect(css.match(/--on-light:\s*#171712\s*;/gi)?.length).toBe(1);
  });

  it("declares no border-radius other than 0", () => {
    const radii = [...css.matchAll(/border-radius\s*:\s*([^;}]+)/gi)].map((m) => m[1].trim());
    expect(radii.filter((v) => v !== "0")).toEqual([]);
  });

  it("sets the shadcn radius variable to 0", () => {
    expect(css).toMatch(/--radius:\s*0\s*;/);
  });
});
