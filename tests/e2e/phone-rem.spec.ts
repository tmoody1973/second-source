// Final fix wave (phone experience): units that follow the browser's own font size, and a phone held sideways.
// Chromium is launched with its default font size set to 20 px (the "Large" setting) through --blink-settings, which moves what a
// rem is inside a media query exactly as the browser's font-size setting does. Recorded S. 1367 stream, no network, no model.
import { readFileSync } from "node:fs";
import { chromium, expect, test, type Page } from "@playwright/test";

const STREAM = readFileSync("tests/fixtures/streams/bill-map-s1367.ndjson", "utf8");
const ID = "d86209bc-1932-4f94-84a1-5f3e3d9d708e";
const NDJSON = "application/x-ndjson; charset=utf-8";
const DONE = '{"type":"done","timings":{"firstStatementsMs":null,"totalMs":1}}\n';

async function billMap(page: Page) {
  await page.route("**/api/ask", (r) => {
    const first = (r.request().postDataJSON() as { kind?: string }).kind === "first_answer";
    return r.fulfill({ status: 200, contentType: NDJSON, headers: first ? { "x-investigation-id": ID } : {}, body: first ? STREAM : DONE });
  });
  await page.route("**/api/tap", (r) => r.fulfill({ status: 200, contentType: NDJSON, body: DONE }));
  await page.route(`**/api/investigations/${ID}`, (r) => r.fulfill({ json: { question: "Who lobbied on S. 1367?", segments: [] } }));
  await page.goto("/?bill=s1367-119");
  await expect(page.locator(".react-flow__node")).toHaveCount(22, { timeout: 30_000 });
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
}

// A browser's own font size cannot be set per context, so this test launches its own Chromium (launchOptions cannot change inside a group).
test("browser font size 20 px, a 900 px window: the phone layout in script and CSS together, a sheet and a Menu, never a missing panel", async ({ baseURL }) => {
  const browser = await chromium.launch({ args: ["--blink-settings=defaultFontSize=20"] });
  try {
    const page = await browser.newPage({ baseURL, viewport: { width: 900, height: 800 } });
    await billMap(page);
    const facts = await page.evaluate(() => ({ root: getComputedStyle(document.documentElement).fontSize, remPhone: matchMedia("(width < 48rem)").matches }));
    expect(facts, "the 20 px font is in force, so 900 px is under 48rem").toEqual({ root: "20px", remPhone: true });
    const handle = page.getByRole("button", { name: /^Side panel/ });
    const menu = page.getByRole("banner").getByRole("button", { name: "Menu" });
    const sheet = await handle.isVisible();
    const column = await page.getByRole("complementary", { name: "Side panel" }).isVisible();
    expect(sheet || column, "either the sheet or the full desktop column shows, never neither").toBe(true);
    await expect(handle, "the sheet, since the CSS has already hidden the desktop column").toBeVisible();
    await expect(menu, "the top bar's controls moved into the Menu").toBeVisible();
    // The peek strip is rem like the handle (h-14): at 20 px text the handle's label still sits wholly on screen.
    const rows = await page.evaluate(() => {
      const h = [...document.querySelectorAll("button")].find((b) => /^Side panel/.test(b.textContent ?? ""))!;
      const label = h.querySelector("span:last-child")!.getBoundingClientRect();
      const box = h.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, labelTop: label.top, labelBottom: label.bottom, inner: innerHeight };
    });
    // The sheet's own 2 px top border takes 2 px of the peek strip, so the handle's padding may end 2 px past the window; its label may not.
    expect(rows.bottom, "the handle is inside the window (less the sheet's 2 px border)").toBeLessThanOrEqual(rows.inner + 2.5);
    expect(rows.labelBottom, "the label is wholly on screen").toBeLessThanOrEqual(rows.inner);
    expect(rows.labelTop).toBeGreaterThanOrEqual(rows.top);
  } finally {
    await browser.close();
  }
});

test.describe("a phone held sideways, 844 by 390", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test("every text control is 16 px or larger, and the page never rubber-bands", async ({ page }) => {
    await billMap(page);
    const out = await page.evaluate(() => ({
      small: [...document.querySelectorAll<HTMLElement>("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea")]
        .map((el) => ({ what: el.getAttribute("aria-label") ?? el.id ?? el.tagName, px: parseFloat(getComputedStyle(el).fontSize) }))
        .filter((c) => c.px < 16),
      count: document.querySelectorAll("input, select, textarea").length,
      overscroll: getComputedStyle(document.documentElement).overscrollBehaviorY,
      coarse: matchMedia("(pointer: coarse)").matches,
    }));
    expect(out.coarse).toBe(true);
    expect(out.count, "there are controls to measure").toBeGreaterThan(0);
    expect(out.small).toEqual([]);
    expect(out.overscroll).toBe("none");
  });
});

test.describe("a laptop window at 200 percent zoom is not a phone held sideways", () => {
  test.use({ viewport: { width: 1100, height: 400 } }); // a laptop window zoomed in: short, wide, a mouse
  test("short and no touch: the desktop column, no sheet", async ({ page }) => {
    await billMap(page);
    await expect(page.getByRole("button", { name: /^Side panel/ })).toHaveCount(0);
  });
});
