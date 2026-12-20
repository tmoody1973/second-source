// /welcome: a static landing page. No model calls, no database, nothing third-party until the visitor presses play.
import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EXAMPLES } from "@/lib/examples";

const BANNED = [
  "received money", "donated by", "influence", "lobbied for", "lobbied against", "on behalf of the hearing", "bought", "paid off",
  "owned by", "controls",
];
const html = async () => renderToStaticMarkup(createElement((await import("@/app/welcome/page")).default));
const text = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const hrefOf = (h: string, label: RegExp) => {
  for (const m of h.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) if (label.test(text(m[2]))) return /href="([^"]*)"/.exec(m[1])?.[1];
};

describe("/welcome page", () => {
  it("has one H1 and a Launch link to the app", async () => {
    const h = await html();
    expect(h.match(/<h1\b/g)).toHaveLength(1);
    expect(hrefOf(h, /^\s*launch\b/i)).toBe("/");
  });

  it("links to /about, the repo, the live app and the saved examples that exist", async () => {
    const h = await html();
    expect(hrefOf(h, /about/i)).toBe("/about");
    expect(h).toContain('href="https://github.com/tmoody1973/second-source"');
    for (const e of EXAMPLES) expect(h).toContain(`href="/s/${e.shareId}"`);
  });

  it("carries the Latent Trace credit as /about words it", async () => {
    const t = text(await html());
    expect(t).toContain("Latent Trace toolkit");
    expect(t).toContain("Apache");
    expect(t).toContain("CC BY 4.0");
    expect(t).toMatch(/OpenUI/);
    expect(t).toMatch(/Monid/);
  });

  it("uses none of the banned phrases and never says lobbied for or against", async () => {
    const t = text(await html()).toLowerCase();
    for (const b of BANNED) expect(t, b).not.toContain(b);
    expect(t).toMatch(/lobbied on/);
  });

  it("gives every image a non-empty alt and only uses files that exist", async () => {
    const h = await html();
    const imgs = [...h.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    expect(imgs.length).toBeGreaterThanOrEqual(4);
    const files = new Set(readdirSync("public/welcome"));
    for (const i of imgs) {
      expect(/alt="[^"]{20,}"/.test(i), i).toBe(true);
      const src = decodeURIComponent(/src="([^"]*)"/.exec(i)![1]);
      const real = /url=([^&"]+)/.exec(src)?.[1] ?? src;
      expect(files.has(decodeURIComponent(real).replace("/welcome/", "")), real).toBe(true);
    }
  });

  it("loads no third-party script, frame or host before the visitor presses play", async () => {
    const h = await html();
    expect(h).not.toMatch(/<iframe|<script[^>]*src="https?:|<link|\ssrc="https?:/i);
    // The plain "Watch on YouTube" anchor loads nothing; only its href may name the host.
    expect([...h.matchAll(/youtube\.com|nocookie/gi)]).toHaveLength([...h.matchAll(/href="https:\/\/www\.youtube\.com\//g)].length);
  });

  it("always offers a plain Watch on YouTube link beside the film", async () => {
    expect(hrefOf(await html(), /watch on youtube/i)).toBe("https://www.youtube.com/watch?v=jfuOHms-ZC4");
  });

  it("says the narration is an AI-generated voice", async () => {
    expect(text(await html())).toContain("Narration is an AI-generated voice.");
  });

  it("makes no model, database or network call", () => {
    const src = ["page.tsx", "video.ts", "DemoFilm.tsx"].map((f) => readFileSync(`app/welcome/${f}`, "utf8")).join("\n");
    expect(src).not.toMatch(/fetch\(|@\/lib\/(db|model|ask)|drizzle|process\.env/);
  });
});

describe("demo film", () => {
  it("shows an honest placeholder while the video id is null", async () => {
    const { DemoFilm } = await import("@/app/welcome/DemoFilm");
    const h = renderToStaticMarkup(createElement(DemoFilm, { videoId: null }));
    expect(h).toContain("Demo film: link coming");
    expect(h).not.toMatch(/<iframe|<button/);
  });

  it("with an id, shows a play button and no iframe until clicked, then uses youtube-nocookie", async () => {
    const { DemoFilm, embedUrl } = await import("@/app/welcome/DemoFilm");
    const h = renderToStaticMarkup(createElement(DemoFilm, { videoId: "abc_DEF-123" }));
    expect(h).toMatch(/<button[^>]*type="button"/);
    expect(h).not.toMatch(/<iframe|youtube/i);
    expect(embedUrl("abc_DEF-123")).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/abc_DEF-123\?/);
  });

  it("keeps the id in one named constant", async () => {
    const v = await import("@/app/welcome/video");
    expect(v.DEMO_VIDEO_ID === null || /^[\w-]{11}$/.test(v.DEMO_VIDEO_ID)).toBe(true);
  });

  it("demo video id is set", async () => {
    const { DEMO_VIDEO_ID } = await import("@/app/welcome/video");
    expect(DEMO_VIDEO_ID).toBe("jfuOHms-ZC4");
    expect(await html()).toContain("Play the demo film");
    expect(await html()).not.toContain("link coming");
  });
});
