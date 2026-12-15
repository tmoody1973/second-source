import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("app/globals.css", "utf8");
const token = (n: string) => (new RegExp(`--${n}:\\s*(#[0-9A-Fa-f]{6})`).exec(css)?.[1] as string);
const lum = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
};
const files = ["components/testing", "components/controls"].flatMap((d) => readdirSync(d).filter((f) => f.endsWith(".tsx") || f.endsWith(".ts")).map((f) => `${d}/${f}`));

describe("testing components text colours (4.5:1 on panel)", () => {
  it("use only bone, mute, coral or panel (on a filled chip) for text; never the dim token", () => {
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/text-dim/);
    }
  });
  it("the pairs they use clear 4.5:1", () => {
    for (const fg of ["bone", "mute", "coral"]) expect(contrast(token(fg), token("panel"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("panel"), token("coral"))).toBeGreaterThanOrEqual(4.5); // Open / Lead chips
    expect(contrast(token("panel"), token("bone"))).toBeGreaterThanOrEqual(4.5); // solid bone button
  });
});
