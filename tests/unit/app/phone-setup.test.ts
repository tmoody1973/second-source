// Phone setup (phone-experience Task 1): viewport, install manifest, icons, and 16 px inputs below 48rem or on a phone held sideways.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

// layout.tsx loads Google fonts at import time; the fonts are not under test here.
vi.mock("next/font/google", () => {
  const font = () => ({ variable: "v", className: "c" });
  return { Archivo_Black: font, Space_Grotesk: font, Space_Mono: font };
});

const GROUND = "#0E0E0B";
const src = (p: string) => readFileSync(p, "utf8");
/** Files under `dir` (any depth) whose text contains one of `needles`; `only` limits to one file name. Plain Node, so no ripgrep is needed on a CI runner. */
const filesWith = (dirs: string[], needles: string[], only?: string) =>
  dirs.flatMap((d) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => `${e.parentPath}/${e.name}`))
    .filter((f) => (only === undefined || f.endsWith(`/${only}`)) && !f.includes("node_modules"))
    .filter((f) => { const t = src(f); return needles.some((n) => t.includes(n)); });

describe("viewport", () => {
  it("covers the notch, takes the ground colour, is dark, and never blocks pinch zoom", async () => {
    const { viewport } = await import("@/app/layout");
    expect(viewport).toMatchObject({ viewportFit: "cover", themeColor: GROUND, colorScheme: "dark" });
    expect(viewport).not.toHaveProperty("maximumScale");
    expect(viewport).not.toHaveProperty("userScalable");
  });

  it("marks the page installable with a status bar that does not overlap content", async () => {
    const { metadata } = await import("@/app/layout");
    expect(metadata.appleWebApp).toMatchObject({ capable: true, title: "Second Source", statusBarStyle: "black" });
  });
});

describe("manifest", () => {
  it("is a standalone app that starts at /, in the palette, with 192 and 512 icons", async () => {
    const manifest = (await import("@/app/manifest")).default();
    expect(manifest).toMatchObject({
      name: "Second Source", short_name: "Second Source", start_url: "/", display: "standalone",
      background_color: GROUND, theme_color: GROUND,
    });
    const sizes = (manifest.icons ?? []).map((i) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  });
});

describe("generated icons", () => {
  it("offers a 192 and a 512 icon and a 180 apple-touch icon, all PNG", async () => {
    const icon = await import("@/app/icon");
    expect(await icon.generateImageMetadata()).toEqual([
      expect.objectContaining({ id: "192", size: { width: 192, height: 192 }, contentType: "image/png" }),
      expect.objectContaining({ id: "512", size: { width: 512, height: 512 }, contentType: "image/png" }),
    ]);
    const apple = await import("@/app/apple-icon");
    expect(apple.size).toEqual({ width: 180, height: 180 });
    expect(apple.contentType).toBe("image/png");
  });
});

// iPhone zooms the page when a focused control has a font under 16 px. Convention: `phone:text-base` on the control.
describe("form controls are 16 px or larger below 48rem or on a phone held sideways", () => {
  const MUST = [
    "components/controls/AskBox.tsx",
    "components/controls/PersonSwitch.tsx",
    "components/learn/TopicPicker.tsx",
    "components/evidence/CopyCitation.tsx",
    "components/workspace/ShareControl.tsx",
    "components/workspace/PanelDials.tsx",
    "components/workspace/Workspace.tsx",
  ];
  it.each(MUST)("%s marks its text control phone:text-base", (file) => {
    expect(src(file)).toContain("phone:text-base");
  });
  it("AskBox no longer leaves text-[15px] unguarded", () => {
    expect(src("components/controls/AskBox.tsx")).toMatch(/text-\[15px\][^`]*phone:text-base|phone:text-base[^`]*text-\[15px\]/);
  });
  it("the presenter page sets 16 px on its input at phone width", () => {
    expect(src("app/presenter/route.ts")).toMatch(/width\s*<\s*48rem\),\s*\(max-height:\s*500px\) and \(pointer:\s*coarse\)\s*\{\s*input\s*\{\s*font-size:\s*16px/);
  });
  it("the presenter page's GET HTML has a viewport meta (without it iOS lays out at 980 px and the 16 px rule never matches)", async () => {
    const html = await (await import("@/app/presenter/route")).GET().text();
    expect(html).toMatch(/<meta name="viewport" content="[^"]*width=device-width/);
    expect(html).not.toMatch(/maximum-scale|user-scalable/);
  });
  it("any route handler that returns raw HTML with an input also carries a viewport meta", () => {
    const files = filesWith(["app"], ["<input"], "route.ts");
    expect(files, "the presenter route is found").toContain("app/presenter/route.ts");
    for (const f of files) expect(src(f), f).toContain('<meta name="viewport"');
  });
  it("every file with a text control is on the list (checkbox, radio and range excluded)", () => {
    const withText = filesWith(["components", "app"], ["<input", "<select", "<textarea"]).filter((f) => {
      const text = src(f);
      const tags = text.match(/<(input|select|textarea)\b[\s\S]*?(\/>|<\/select>|>\s*\n?\s*<button)/g) ?? [];
      return tags.length > 0 && tags.some((t) => !/type="(checkbox|radio|range)"/.test(t));
    });
    for (const f of withText) expect([...MUST, "app/presenter/route.ts"], f).toContain(f);
  });
});

describe("touch CSS", () => {
  const css = src("app/globals.css");
  const phone = css.slice(css.indexOf("@media (width < 48rem), (max-height: 500px) and (pointer: coarse)"));
  it("removes the double-tap delay and the grey tap flash, and adds a pressed state, only at phone width", () => {
    expect(phone).toMatch(/touch-action:\s*manipulation/);
    expect(phone).toMatch(/-webkit-tap-highlight-color:\s*transparent/);
    expect(phone).toMatch(/:active/);
    expect(phone).toMatch(/overscroll-behavior/);
  });
});
