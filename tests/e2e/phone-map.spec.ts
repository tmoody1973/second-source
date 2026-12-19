// Phone plan Task 2 end to end: after a question, a phone gets the whole map and the side panel as a bottom sheet (peek, half,
// full). The S. 1367 bill map is the recorded stream tests/fixtures/streams/bill-map-s1367.ndjson (as tests/e2e/show-on-the-map);
// a tap's panel and branch requests get an empty finished stream. No network, no model, no database.
// Emulation: Chromium with isMobile and hasTouch (no WebKit is installed for Playwright here). Touch drags are real trusted touches
// sent through the Chrome DevTools Protocol (Input.dispatchTouchEvent), which fire pointer and touch events as a finger would;
// Playwright's own touchscreen API only taps. This is not Safari on an iPhone: see the task report for what that leaves unchecked.
import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const SHOTS = ".superpowers/sdd/2026-12-19-phone-experience/shots";
const STREAM = readFileSync("tests/fixtures/streams/bill-map-s1367.ndjson", "utf8");
const ID = "d86209bc-1932-4f94-84a1-5f3e3d9d708e";
const NDJSON = "application/x-ndjson; charset=utf-8";
const DONE = '{"type":"done","timings":{"firstStatementsMs":null,"totalMs":1}}\n';
const SAVED = { question: "Who lobbied on S. 1367?", segments: [] };

async function billMap(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.route("**/api/ask", (r) => {
    const first = (r.request().postDataJSON() as { kind?: string }).kind === "first_answer";
    return r.fulfill({ status: 200, contentType: NDJSON, headers: first ? { "x-investigation-id": ID } : {}, body: first ? STREAM : DONE });
  });
  await page.route("**/api/tap", (r) => r.fulfill({ status: 200, contentType: NDJSON, body: DONE }));
  await page.route(`**/api/investigations/${ID}`, (r) => r.fulfill({ json: SAVED }));
  await page.goto("/?bill=s1367-119");
  await expect(boxes(page)).toHaveCount(22, { timeout: 30_000 });
  await settled(page);
  return errors;
}
const boxes = (page: Page) => page.getByRole("region", { name: "Map" }).locator(".react-flow__node");
const sheet = (page: Page) => page.getByTestId("bottom-sheet");
const handle = (page: Page) => page.getByRole("button", { name: /^Side panel/ });
const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
const rect = (page: Page, sel: string) => page.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width }; });
const viewport = (page: Page) => page.locator(".react-flow__viewport").evaluate((el) => getComputedStyle(el).transform);

/** A one-finger drag from (x, y) by (dx, dy), as trusted touches; `hold` ms of stillness before lifting (no flick). */
async function drag(page: Page, x: number, y: number, dx: number, dy: number, hold = 150) {
  const cdp = await page.context().newCDPSession(page);
  const at = (px: number, py: number) => [{ x: Math.round(px), y: Math.round(py) }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(x, y) });
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(x + (dx * i) / steps, y + (dy * i) / steps) });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(hold);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

test.describe("390 by 844, touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the map fills the screen and the sheet peeks; Enter, Space and Escape move it; nothing off the screen takes focus", async ({ page }) => {
    const errors = await billMap(page);
    expect((await page.getByRole("region", { name: "Map" }).boundingBox())!.width).toBeGreaterThanOrEqual(300);
    await expect(sheet(page)).toHaveAttribute("data-snap", "peek");
    await expect(handle(page)).toHaveAttribute("aria-expanded", "false");
    await expect(handle(page)).toHaveText("Side panel");
    const peek = await rect(page, '[data-testid="bottom-sheet"]');
    expect(peek.top).toBeGreaterThan(844 - 110); // the 56 px handle row (no home bar in this emulation)
    expect(peek.top).toBeLessThan(844 - 50);
    // The map's own bottom row (legend, Fit map) sits above the peeking sheet, not under it.
    const fit = await page.getByRole("button", { name: "Fit map" }).boundingBox();
    expect(fit!.y + fit!.height).toBeLessThanOrEqual(peek.top);
    await page.screenshot({ path: `${SHOTS}/390-peek.png` });

    // At peek the panel is clipped and inert: Tab from the handle never lands inside it.
    await handle(page).focus();
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.querySelector('[data-testid="bottom-sheet"] [id]')?.contains(document.activeElement) ?? false)).toBe(false);

    await handle(page).focus();
    await page.keyboard.press("Enter");
    await expect(sheet(page)).toHaveAttribute("data-snap", "half");
    await expect(handle(page)).toHaveAttribute("aria-expanded", "true");
    await settled(page);
    await page.screenshot({ path: `${SHOTS}/390-half.png` });
    await page.keyboard.press("Space");
    await expect(sheet(page)).toHaveAttribute("data-snap", "full");
    await settled(page);
    // Full stops under the top bar: the ask box stays in view.
    const [header, full] = await Promise.all([rect(page, "header"), rect(page, '[data-testid="bottom-sheet"]')]);
    expect(full.top).toBeGreaterThanOrEqual(header.bottom - 1);
    await expect(page.getByRole("textbox", { name: /Ask a question/ })).toBeInViewport();
    await page.screenshot({ path: `${SHOTS}/390-full.png` });
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveAttribute("data-snap", "half");
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveAttribute("data-snap", "peek");
    await expect(handle(page)).toBeFocused();
    expect(errors.filter((e) => /hydrat/i.test(e))).toEqual([]);
  });

  test("tapping a box raises the sheet to half, and the box stays in view above it", async ({ page }) => {
    await billMap(page);
    const peek = await rect(page, '[data-testid="bottom-sheet"]');
    const flow = await rect(page, ".react-flow");
    // The lowest box fully in view at peek: the one a half sheet would cover unless the map moves it.
    const pick = await boxes(page).evaluateAll((els, lim) => {
      const seen = els.map((el) => ({ id: el.getAttribute("data-id") ?? "", r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.top >= lim.top && r.bottom <= lim.bottom && r.left >= 0 && r.right <= window.innerWidth);
      return seen.sort((a, b) => b.r.top - a.r.top)[0] ?? null;
    }, { top: flow.top, bottom: peek.top });
    expect(pick).not.toBeNull();
    const box = page.locator(`.react-flow__node[data-id="${pick!.id}"]`);
    const b = (await box.boundingBox())!;
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await expect(sheet(page)).toHaveAttribute("data-snap", "half");
    await expect(handle(page)).toContainText(/Side panel: .+/);
    await settled(page);
    const [after, half] = await Promise.all([box.boundingBox(), rect(page, '[data-testid="bottom-sheet"]')]);
    expect(after!.y).toBeGreaterThanOrEqual(flow.top - 1);
    expect(after!.y + after!.height).toBeLessThanOrEqual(half.top + 1);
    await page.screenshot({ path: `${SHOTS}/390-after-tap.png` });
  });

  test("when the sheet grows over a chosen box, the map moves it back into view, unless the person has moved the map", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 1400 }); // tall: half is a true half here, not capped by the map's top strip
    await billMap(page);
    const flow0 = await rect(page, ".react-flow");
    const peek0 = await rect(page, '[data-testid="bottom-sheet"]');
    const id = await boxes(page).evaluateAll((els, lim) => els.map((el) => ({ id: el.getAttribute("data-id") ?? "", r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.top >= lim.top && r.bottom <= lim.bottom && r.left >= 0 && r.right <= window.innerWidth)
      .sort((a, b) => b.r.top - a.r.top)[0]?.id ?? null, { top: flow0.top, bottom: peek0.top });
    expect(id).not.toBeNull();
    const box = page.locator(`.react-flow__node[data-id="${id}"]`);
    const b = (await box.boundingBox())!;
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await expect(sheet(page)).toHaveAttribute("data-snap", "half");
    await settled(page);
    // Shorter screen: the half sheet now starts about 150 px higher, over where the box was fitted.
    const tall = await rect(page, '[data-testid="bottom-sheet"]');
    await page.setViewportSize({ width: 390, height: 1100 });
    await expect.poll(async () => (await rect(page, '[data-testid="bottom-sheet"]')).top).toBeLessThan(tall.top - 100);
    await settled(page);
    await expect.poll(async () => (await box.boundingBox())!.y + b.height <= (await rect(page, '[data-testid="bottom-sheet"]')).top + 1).toBe(true);
    // After a pan by hand the map is the person's: the sheet changing size again does not move it.
    const at = await rect(page, '[data-testid="bottom-sheet"]');
    const flow = await rect(page, ".react-flow");
    const empty = await page.evaluate(({ top, bottom }) => {
      for (let y = top + 10; y < bottom - 10; y += 12)
        for (let x = 20; x < window.innerWidth - 20; x += 12) if (document.elementFromPoint(x, y)?.classList.contains("react-flow__pane")) return { x, y };
      return null;
    }, { top: flow.top, bottom: at.top });
    expect(empty).not.toBeNull();
    await drag(page, empty!.x, empty!.y, -40, 0);
    const panned = await viewport(page);
    await page.setViewportSize({ width: 390, height: 1300 });
    await settled(page);
    await page.waitForTimeout(300);
    expect(await viewport(page)).toBe(panned);
  });

  test("dragging the handle moves the sheet; dragging the map pans it and leaves the sheet; the sheet body scrolls, the page does not", async ({ page }) => {
    await billMap(page);
    const h = (await handle(page).boundingBox())!;
    const before = await rect(page, '[data-testid="bottom-sheet"]');
    await drag(page, h.x + h.width / 2, h.y + h.height / 2, 0, -260);
    await expect(sheet(page)).toHaveAttribute("data-snap", "half");
    await settled(page);
    expect((await rect(page, '[data-testid="bottom-sheet"]')).top).toBeLessThan(before.top - 150);

    // A drag on empty map: React Flow pans; the sheet stays at half and where it was.
    const at = await rect(page, '[data-testid="bottom-sheet"]');
    const flow = await rect(page, ".react-flow");
    const empty = await page.evaluate(({ top, bottom }) => {
      for (let y = top + 10; y < bottom - 10; y += 12)
        for (let x = 20; x < window.innerWidth - 20; x += 12) if (document.elementFromPoint(x, y)?.classList.contains("react-flow__pane")) return { x, y };
      return null;
    }, { top: flow.top, bottom: at.top });
    expect(empty).not.toBeNull();
    const view = await viewport(page);
    await drag(page, empty!.x, empty!.y, -80, -60);
    await expect.poll(() => viewport(page)).not.toBe(view);
    await expect(sheet(page)).toHaveAttribute("data-snap", "half");
    expect((await rect(page, '[data-testid="bottom-sheet"]')).top).toBe(at.top);

    // Full, then a finger scroll inside the panel: the panel scrolls; the sheet and the map under it stay where they are.
    // (Overscroll containment, the scroll not chaining past the panel's end, cannot be seen here: the page and <main> cannot scroll
    // at all, so nothing would move without it either. Only the class check in tests/unit/workspace/bottom-sheet.test.tsx covers it.)
    await handle(page).click();
    await expect(sheet(page)).toHaveAttribute("data-snap", "full");
    await settled(page);
    const scroller = page.getByTestId("panel-scroll");
    expect(await scroller.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    const [map, top] = [await viewport(page), (await rect(page, '[data-testid="bottom-sheet"]')).top];
    const s = (await scroller.boundingBox())!;
    await drag(page, s.x + s.width / 2, s.y + s.height * 0.7, 0, -300, 0);
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await expect(sheet(page)).toHaveAttribute("data-snap", "full");
    expect((await rect(page, '[data-testid="bottom-sheet"]')).top).toBe(top);
    expect(await viewport(page)).toBe(map);
  });

  // Carried from the Task 2 review: a drag to peek with focus inside the sheet's body leaves focus on the handle, not on the page.
  test("dragging the handle down to peek with focus in the sheet's body moves focus to the handle", async ({ page }) => {
    await billMap(page);
    await handle(page).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    await expect(sheet(page)).toHaveAttribute("data-snap", "full");
    await settled(page);
    const inBody = () => page.evaluate(() => document.getElementById(document.querySelector('[data-testid="bottom-sheet"] button[aria-controls]')!.getAttribute("aria-controls")!)!.contains(document.activeElement));
    await page.getByRole("button", { name: "Show official wording" }).focus();
    expect(await inBody()).toBe(true);
    const h = (await handle(page).boundingBox())!;
    // A touch on the handle could focus it by itself, which would make this pass without the sheet's own rule: say which it was.
    const cdp = await page.context().newCDPSession(page);
    const x = Math.round(h.x + h.width / 2);
    const y0 = Math.round(h.y + h.height / 2);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
    for (let i = 1; i <= 12; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 + Math.round((700 * i) / 12) }] });
      await page.waitForTimeout(16);
    }
    test.info().annotations.push({ type: "focus still in the body mid-drag", description: String(await inBody()) });
    await page.waitForTimeout(150);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    await expect(sheet(page)).toHaveAttribute("data-snap", "peek");
    await expect(handle(page)).toBeFocused();
  });

  test("reduced motion: the sheet snaps without a transition", async ({ page }) => {
    await billMap(page);
    expect(await sheet(page).evaluate((el) => getComputedStyle(el).transitionProperty)).toMatch(/^transform/); // Tailwind adds translate, scale, rotate
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await sheet(page).evaluate((el) => getComputedStyle(el).transitionProperty)).toBe("none");
  });
});

test.describe("844 by 390, a phone held sideways", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test("the sheet offers peek and full only, and a tapped box leaves it at peek", async ({ page }) => {
    await billMap(page);
    expect((await page.getByRole("region", { name: "Map" }).boundingBox())!.width).toBeGreaterThanOrEqual(300);
    await expect(sheet(page)).toHaveAttribute("data-snap", "peek");
    await page.screenshot({ path: `${SHOTS}/844x390-peek.png` });
    await handle(page).click();
    await expect(sheet(page)).toHaveAttribute("data-snap", "full");
    await settled(page);
    await page.screenshot({ path: `${SHOTS}/844x390-full.png` });
    await handle(page).click();
    await expect(sheet(page)).toHaveAttribute("data-snap", "peek");
    // A drag that would land on half anywhere else lands on peek or full.
    const h = (await handle(page).boundingBox())!;
    await drag(page, h.x + h.width / 2, h.y + h.height / 2, 0, -120);
    await expect(sheet(page)).not.toHaveAttribute("data-snap", "half");
    if ((await sheet(page).getAttribute("data-snap")) === "full") await handle(page).click();
    await expect(sheet(page)).toHaveAttribute("data-snap", "peek");
    // Sideways the canvas is a thin strip (see the task report): tap the part of a box that is in it.
    await settled(page); // the sheet slides for 280 ms; a tap during it can land on the moving handle
    const flow = await rect(page, ".react-flow");
    const legend = (await page.getByRole("group", { name: "Legend" }).boundingBox())!;
    const spot = await boxes(page).evaluateAll((els, lim) => {
      const hits = els.map((el) => el.getBoundingClientRect()).map((r) => ({ x: (Math.max(r.left, 0) + Math.min(r.right, window.innerWidth)) / 2, top: Math.max(r.top, lim.top), bottom: Math.min(r.bottom, lim.bottom), w: Math.min(r.right, window.innerWidth) - Math.max(r.left, 0) }))
        .filter((h) => h.bottom - h.top >= 4 && h.w > 20);
      return hits[0] ? { x: hits[0].x, y: (hits[0].top + hits[0].bottom) / 2 } : null;
    }, { top: flow.top, bottom: Math.min(flow.bottom, legend.y) });
    expect(spot).not.toBeNull();
    await page.touchscreen.tap(spot!.x, spot!.y);
    await expect(handle(page)).toContainText(/Side panel: .+/);
    await expect(sheet(page)).toHaveAttribute("data-snap", "peek");
  });
});

test.describe("1280 by 800, a desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the map and the side panel sit side by side, and there is no sheet", async ({ page }) => {
    await billMap(page);
    await expect(sheet(page)).toHaveCount(0);
    const [map, panel] = await Promise.all([page.getByRole("region", { name: "Map" }).boundingBox(), page.getByRole("complementary", { name: "Side panel" }).boundingBox()]);
    expect(panel!.width).toBe(480);
    expect(Math.round(map!.x + map!.width)).toBe(Math.round(panel!.x));
  });

  test("a desktop window as short as a sideways phone, with a mouse, keeps the side panel", async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await billMap(page);
    await expect(sheet(page)).toHaveCount(0);
    expect((await page.getByRole("complementary", { name: "Side panel" }).boundingBox())!.width).toBe(400);
  });
});
