// Phone plan Task 3 end to end: the compact phone top bar and its Menu, the share sheet, and the folded map status line that gives
// the map its room. The S. 1367 bill map is the recorded stream tests/fixtures/streams/bill-map-s1367.ndjson (as phone-map.spec);
// /api/share is answered here. No network, no model, no database (except the saved-link test, which skips without its row).
// Emulation: Chromium with isMobile and hasTouch; no WebKit is installed here. navigator.share is stubbed to record its calls: that
// shows the button calls it with the link, not that an iPhone's share sheet opens.
import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { EXAMPLES } from "@/lib/examples";

// On CI a missing share row is a failure (the database is wrong), not a reason to skip; locally it skips.
const CI = Boolean(process.env.CI);
function needRow(res: { status(): number } | null | undefined) {
  if (res?.status() !== 404) return;
  if (CI) throw new Error("the saved example's share row is missing from the database CI runs against");
  test.skip(true, "the example's share row is not in this database");
}

const SHOTS = ".superpowers/sdd/2026-12-19-phone-experience/shots";
const STREAM = readFileSync("tests/fixtures/streams/bill-map-s1367.ndjson", "utf8");
const ID = "d86209bc-1932-4f94-84a1-5f3e3d9d708e";
const NDJSON = "application/x-ndjson; charset=utf-8";
const DONE = '{"type":"done","timings":{"firstStatementsMs":null,"totalMs":1}}\n';
// Test-only edits of the recorded stream, to put a rule-5 gap notice on the status line (fix round 1). No app data changes.
const LINE_GAP = STREAM.replace('{"type":"done"', '{"type":"link_dropped","from":"client:155665","to":"bill:s1367-119","recordRef":"r1","reason":"record_not_on_file"}\n{"type":"done"');
const PARTIAL = STREAM.replace('{"type":"ranked",', '{"type":"ranked","partial":true,');
// Fix round 3: the saved S. 1367 stream leaves 45 other client records not drawn, a gap. These two variants are the map with no
// gap at all, and the map drawing only 4 of the 14 ranked records.
const NO_GAP = STREAM.replace('"others":45', '"others":0');
const PART_DRAWN = STREAM.replace('"shown":14,"of":14', '"shown":4,"of":14');
// Everyone's words, the default voice: the expert voice says "45 other client records not drawn".
const OTHERS_TEXT = "45 others not drawn";
const GAP_TEXT = "1 line not drawn: no matching filing";

async function billMap(page: Page, stream = STREAM) {
  await page.route("**/api/ask", (r) => {
    const first = (r.request().postDataJSON() as { kind?: string }).kind === "first_answer";
    return r.fulfill({ status: 200, contentType: NDJSON, headers: first ? { "x-investigation-id": ID } : {}, body: first ? stream : DONE });
  });
  await page.route("**/api/tap", (r) => r.fulfill({ status: 200, contentType: NDJSON, body: DONE }));
  await page.route(`**/api/investigations/${ID}`, (r) => r.fulfill({ json: { question: "Who lobbied on S. 1367?", segments: [] } }));
  await page.goto("/?bill=s1367-119");
  await expect(page.locator(".react-flow__node")).toHaveCount(22, { timeout: 30_000 });
  await settled(page);
}
const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
const menuButton = (page: Page) => page.getByRole("banner").getByRole("button", { name: "Menu" });
/** The menu's panel, by the id its button names. */
const panelId = async (page: Page) => (await menuButton(page).getAttribute("aria-controls"))!;
const inPanel = (page: Page, id: string) => page.evaluate((i) => document.getElementById(i)?.contains(document.activeElement) ?? false, id);
const box = (page: Page, sel: string) => page.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, width: r.width }; });
/** The map's own canvas: what is left for boxes and lines once the bar, the status line and the key take their share. */
const mapHeight = async (page: Page) => (await box(page, ".react-flow")).height;
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth || document.body.scrollWidth > window.innerWidth);
/** Ruling after fix round 1: Details and Walk me through this share one row on a phone. */
async function oneRow(page: Page) {
  const [d, w] = await Promise.all([page.getByRole("button", { name: "Details" }).boundingBox(), page.getByRole("button", { name: "Walk me through this" }).boundingBox()]);
  expect(Math.abs(d!.y - w!.y)).toBeLessThanOrEqual(1);
  expect(d!.height).toBeGreaterThanOrEqual(44);
  expect(w!.height).toBeGreaterThanOrEqual(44);
}
const focusName = (page: Page) => page.evaluate(() => { const a = document.activeElement as HTMLElement | null; return a ? (a.getAttribute("aria-label") ?? (a.tagName === "SELECT" ? `select:${(a as HTMLSelectElement).labels?.[0]?.textContent}` : a.textContent?.trim())) : null; });

test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

test.describe("390 by 844, touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("home: wordmark and Menu, then the ask box; the bar is at most 120 px; the menu is keyboard-reachable and lets go", async ({ page }) => {
    await page.goto("/");
    await expect(menuButton(page)).toBeVisible();
    const header = await box(page, "header");
    expect(header.height).toBeLessThanOrEqual(120);
    const ask = page.getByRole("textbox", { name: /Ask a question/ });
    expect(await ask.evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");
    expect((await ask.boundingBox())!.width).toBeGreaterThanOrEqual(200);
    expect(await sideways(page)).toBe(false);
    const m = (await menuButton(page).boundingBox())!;
    expect(m.width).toBeGreaterThanOrEqual(44);
    expect(m.height).toBeGreaterThanOrEqual(44);
    expect(m.y + m.height).toBeLessThanOrEqual((await ask.boundingBox())!.y); // row one, above the ask box
    await expect(menuButton(page)).toHaveAttribute("aria-expanded", "false");
    for (const c of [page.getByRole("button", { name: "Show the code" }), page.getByRole("combobox", { name: "Viewing as" }), page.getByRole("link", { name: "About" })]) await expect(c).toBeHidden();
    await page.screenshot({ path: `${SHOTS}/task3-390-home.png` });

    // Keyboard: Enter opens and focus moves in; Tab walks the items in order and then leaves the menu (no trap); Escape closes.
    await menuButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(menuButton(page)).toHaveAttribute("aria-expanded", "true");
    expect(await focusName(page)).toBe("Show the code");
    await page.keyboard.press("Tab");
    expect(await focusName(page)).toBe("select:Viewing as");
    await page.keyboard.press("Tab");
    expect(await focusName(page)).toBe("About");
    const id = await panelId(page);
    const panel = await page.evaluate((i) => { const r = document.getElementById(i)!.getBoundingClientRect(); return { left: r.left, right: r.right, bottom: r.bottom }; }, id);
    expect(panel.left).toBeGreaterThanOrEqual(16);
    expect(panel.right).toBeLessThanOrEqual(390 - 16);
    expect(panel.bottom).toBeLessThanOrEqual(844);
    await page.screenshot({ path: `${SHOTS}/task3-390-menu-open.png` });
    await page.keyboard.press("Tab");
    expect(await inPanel(page, id)).toBe(false); // Tab carried on past the menu
    await page.keyboard.press("Shift+Tab");
    expect(await focusName(page)).toBe("About");
    await page.keyboard.press("Escape");
    await expect(menuButton(page)).toHaveAttribute("aria-expanded", "false");
    await expect(menuButton(page)).toBeFocused();

    // A tap outside, on plain text, closes it and focus goes back to the Menu button.
    await menuButton(page).tap();
    await expect(menuButton(page)).toHaveAttribute("aria-expanded", "true");
    // A point below the open menu on plain text (not a control): the menu covers the top of the New to this box.
    const spot = await page.evaluate((i) => {
      const below = document.getElementById(i)!.getBoundingClientRect().bottom + 8;
      for (let y = below; y < window.innerHeight - 8; y += 8)
        for (let x = 40; x < window.innerWidth - 40; x += 20) {
          const el = document.elementFromPoint(x, y);
          if (el && el.tagName === "P" && !el.closest("a, button, input, select, label, form")) return { x, y };
        }
      return null;
    }, await panelId(page));
    expect(spot).not.toBeNull();
    await page.touchscreen.tap(spot!.x, spot!.y);
    await expect(menuButton(page)).toHaveAttribute("aria-expanded", "false");
    await expect(menuButton(page)).toBeFocused();
  });

  test("after a bill map: the status folds to one line and Details; the map is at least 300 px tall at peek", async ({ page }) => {
    await billMap(page, NO_GAP);
    await expect(page.getByTestId("bottom-sheet")).toHaveAttribute("data-snap", "peek");
    expect((await box(page, "header")).height).toBeLessThanOrEqual(120);
    await expect(page.getByText("Map · 22 nodes · 0 leads")).toBeVisible();
    const details = page.getByRole("button", { name: "Details" });
    await expect(details).toHaveAttribute("aria-expanded", "false");
    expect((await details.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByText("Drawn from the records alone, without the model")).toBeHidden();
    await expect(page.getByRole("button", { name: "Walk me through this" })).toBeVisible();
    const height = await mapHeight(page);
    test.info().annotations.push({ type: "map height at 390 by 844, peek", description: `${Math.round(height)} px` });
    expect(height).toBeGreaterThanOrEqual(300);
    await oneRow(page);
    expect(await sideways(page)).toBe(false);
    await page.screenshot({ path: `${SHOTS}/task3-390-peek.png` });

    await details.tap();
    await expect(details).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText("Drawn from the records alone, without the model")).toBeVisible();
    await expect(page.getByText(/ranked in groups of similar names/)).toBeVisible();
    await settled(page);
    await page.screenshot({ path: `${SHOTS}/task3-390-status-open.png` });
    await details.tap();
    await expect(page.getByText("Drawn from the records alone, without the model")).toBeHidden();
  });

  test("Share in the menu: the box fits the screen less 32 px, and Share… hands the link to the share sheet", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __shared: unknown[] };
      w.__shared = [];
      Object.defineProperty(navigator, "share", { configurable: true, value: async (data: unknown) => void w.__shared.push(data) });
    });
    await page.route("**/api/share", (r) => r.fulfill({ json: { id: "abc", path: "/s/abc" } }));
    await billMap(page);
    await menuButton(page).tap();
    await page.getByRole("button", { name: "Share", exact: true }).tap();
    const region = page.getByRole("region", { name: "Share this investigation" });
    await expect(region.getByRole("textbox")).toBeVisible();
    const r = await region.boundingBox();
    expect(r!.x).toBeGreaterThanOrEqual(16);
    expect(r!.x + r!.width).toBeLessThanOrEqual(390 - 16);
    expect(r!.width).toBeLessThanOrEqual(390 - 32);
    await expect(region.getByRole("button", { name: "Copy link" })).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/task3-390-share.png` });
    await region.getByRole("button", { name: "Share…" }).tap();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared)).toEqual([{ url: new URL("/s/abc", page.url()).toString() }]);
    // The menu sits over the sheet, and the sheet still answers once it closes.
    // The first Escape closes only the share box (it is handled there); the Menu around it stays open until the second.
    await page.keyboard.press("Escape");
    await expect(region).toHaveCount(0);
    await expect(menuButton(page)).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(menuButton(page)).toHaveAttribute("aria-expanded", "false");
    await page.getByRole("button", { name: /^Side panel/ }).tap();
    await expect(page.getByTestId("bottom-sheet")).toHaveAttribute("data-snap", "half");
  });

  test("a saved link keeps its question and SAVED badge in the bar, and Ask your own question in the menu", async ({ page }) => {
    const res = await page.goto(`/s/${EXAMPLES[2]!.shareId}`);
    needRow(res);
    const header = page.getByRole("banner");
    await expect(menuButton(page)).toBeVisible(); // the phone bar replaces the server's wide one on the render after hydration
    const badge = header.getByText(/^Saved /);
    await expect(badge).toBeVisible();
    const b = (await badge.boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(390);
    expect((await box(page, "header")).height).toBeLessThanOrEqual(120);
    expect(await sideways(page)).toBe(false);
    await settled(page);
    await page.screenshot({ path: `${SHOTS}/task3-390-saved.png` });
    await menuButton(page).tap();
    await expect(header.getByRole("link", { name: "Ask your own question" })).toBeVisible();
    await expect(header.getByRole("combobox", { name: "Viewing as" })).toHaveCount(0);
  });
});

// Fix round 1: the server sends the wide bar; below 768 px its right-hand controls are hidden by CSS and the wordmark row is 44 px
// tall, so the bar does not jump when the phone bar (with its Menu button) replaces it after the page loads.
test("390 by 844 without JavaScript: the wide bar's right-hand controls are hidden, and the bar is within 4 px of the phone bar", async ({ browser, page }) => {
  const options = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
  const off = await browser.newContext({ ...options, javaScriptEnabled: false });
  const raw = await off.newPage();
  await raw.goto("/");
  await expect(raw.getByRole("textbox", { name: /Ask a question/ })).toBeVisible();
  await expect(raw.locator('header a[href="/about"]')).toBeHidden();
  await expect(raw.getByRole("combobox", { name: "Viewing as" })).toBeHidden();
  await expect(raw.getByRole("button", { name: "Show the code" })).toBeHidden();
  const before = await box(raw, "header");
  await raw.screenshot({ path: `${SHOTS}/task3-fix-390-nojs.png` });
  await off.close();
  await page.setViewportSize(options.viewport);
  await page.goto("/");
  await expect(menuButton(page)).toBeVisible();
  const after = await box(page, "header");
  test.info().annotations.push({ type: "bar height without and with JavaScript", description: `${before.height} px, ${after.height} px` });
  expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(4);
});

// Task 6 fix round 1: the server sends the desktop tree and the phone tree takes over after the page's JavaScript hydrates. Before
// that, a saved link at phone width showed a 400 px panel, a 0 px map and no sheet (63 ms at normal speed, 0.7 s with a 6x slower
// processor). A saved link streams in through Suspense, whose swap is an inline script, so switching JavaScript off keeps the
// "Opening..." fallback forever; instead the app's script files are blocked, which leaves exactly the server's markup on screen.
// That markup must already read as a phone: a map as tall as the screen less the bar, and no side panel.
test("390 by 844 before hydration: a saved link's server markup has a tall map and no side panel", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const raw = await ctx.newPage();
  await raw.route(/\/_next\/static\/.*\.js/, (r) => r.abort());
  const res = await raw.goto(`/s/${EXAMPLES[2]!.shareId}`);
  needRow(res);
  const map = raw.getByRole("region", { name: "Map" });
  await expect(map).toBeAttached({ timeout: 30_000 });
  await raw.waitForTimeout(500);
  const m = (await map.boundingBox())!;
  expect(m.height, "the map region is taller than 300 px").toBeGreaterThan(300);
  expect(m.width, "and as wide as the screen").toBeGreaterThanOrEqual(390);
  await expect(raw.getByRole("complementary", { name: "Side panel" })).toBeHidden();
  await expect(raw.getByRole("button", { name: /Side panel/ }), "no sheet handle yet: the sheet is drawn by script, which has not run").toHaveCount(0);
  await raw.screenshot({ path: `${SHOTS}/task6r1-390-prehydration-saved.png` });
  await ctx.close();
});

// Task 6 fix round 1, second look at the same flash: once the page hydrated, the bottom sheet mounted at full height and slid down
// to peek (its 280 ms slide, several times longer on a slow phone), covering the map for a moment. It must appear at peek. The page
// can still settle a few pixels once the bar swap has finished, so frames within 40 px of the rest position are allowed.
test("390 by 844, processor 6x slower: the sheet never shows above its peek position on a saved link", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    const seen: number[] = [];
    (window as unknown as { __tops: number[] }).__tops = seen;
    const tick = () => {
      const el = document.querySelector('[data-testid="bottom-sheet"]');
      if (el && getComputedStyle(el).visibility !== "hidden") seen.push(Math.round(el.getBoundingClientRect().top));
      if (seen.length < 600) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const cdp = await ctx.newCDPSession(p);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  const res = await p.goto(`/s/${EXAMPLES[2]!.shareId}`);
  needRow(res);
  await expect(p.getByTestId("bottom-sheet")).toBeVisible({ timeout: 60_000 });
  await p.waitForTimeout(1500);
  const tops = await p.evaluate(() => (window as unknown as { __tops: number[] }).__tops);
  const rest = tops[tops.length - 1]!;
  expect(rest, "the sheet rests near the bottom at peek").toBeGreaterThan(844 - 110);
  expect(Math.min(...tops), `no frame had the sheet higher than its peek position (tops: ${[...new Set(tops)].join(", ")})`).toBeGreaterThanOrEqual(rest - 40);
  await ctx.close();
});

// Task 6 fix round 1: at 844 by 390 the share box sat in a 262 px scrolling popover with Copy link and Delete link sliced by its
// bottom border. Now nothing is sliced at rest, and every control is whole once scrolled to.
test.describe("844 by 390, the share box in the Menu", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  test("Copy link and Delete link are whole at rest, and every control is whole when scrolled to", async ({ page }) => {
    await page.route("**/api/share", (r) => r.fulfill({ json: { id: "abc", path: "/s/abc" } }));
    await billMap(page);
    await menuButton(page).tap();
    await page.getByRole("button", { name: "Share", exact: true }).tap();
    const region = page.getByRole("region", { name: "Share this investigation" });
    await expect(region.getByRole("textbox")).toBeVisible();
    const id = await panelId(page);
    const popover = page.locator(`[id="${id}"]`);
    const popBox = async () => (await popover.boundingBox())!;
    const whole = async (name: string, loc: ReturnType<Page["locator"]>, scroll: boolean) => {
      if (scroll) await loc.scrollIntoViewIfNeeded();
      const c = (await loc.boundingBox())!;
      const p = await popBox();
      expect(c.y, `${name}: top inside the popover`).toBeGreaterThanOrEqual(p.y);
      expect(c.y + c.height, `${name}: bottom inside the popover`).toBeLessThanOrEqual(p.y + p.height + 0.5);
    };
    expect(await popover.evaluate((el) => el.scrollTop), "at rest").toBe(0);
    await whole("Copy link (at rest)", region.getByRole("button", { name: "Copy link" }), false);
    await whole("Delete link (at rest)", region.getByRole("button", { name: "Delete link" }), false);
    await page.screenshot({ path: `${SHOTS}/task6r1-844x390-share.png` });
    const controls = popover.locator("button, a[href], select, input");
    for (let i = 0; i < (await controls.count()); i++) {
      const c = controls.nth(i);
      await whole(`control ${i} (${(await c.textContent())?.trim() || (await c.getAttribute("aria-label")) || (await c.evaluate((e) => e.tagName))})`, c, true);
    }
    await region.getByRole("button", { name: "Close" }).scrollIntoViewIfNeeded();
    await whole("Close", region.getByRole("button", { name: "Close" }), false);
  });
});

// Task 6 fix round 1: the board's table scrolls sideways inside its box on a phone, with no sign of it. A right-edge shade (CSS only,
// phone width only) now says there is more. Desktop keeps its plain box.
for (const [w, h, shade] of [[390, 844, true], [1280, 800, false]] as const) {
  test(`${w} wide: the board table's scroll box ${shade ? "has" : "has no"} edge shade`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(shade ? { hasTouch: true, isMobile: true } : {}) });
    const p = await ctx.newPage();
    const res = await p.goto(`/s/${EXAMPLES[2]!.shareId}`);
    needRow(res);
    const scroller = p.locator("[aria-label$='one row per seat']");
    await expect(scroller).toBeAttached({ timeout: 30_000 });
    // Polled: on a busy machine the stylesheet can land a moment after the markup.
    const bg = () => scroller.evaluate((el) => getComputedStyle(el).backgroundImage);
    if (shade) await expect.poll(bg).toContain("linear-gradient");
    else await expect.poll(bg).toBe("none");
    await ctx.close();
  });
}

// Fix round 1 (rule 5): a gap notice stays beside the count while the method text is folded. Heights are reported, not asserted:
// the room a notice takes is the notice's, and it must show.
for (const [w, h] of [[390, 844], [844, 390]] as const) {
  test.describe(`${w} by ${h}, touch, a gap notice on the map`, () => {
    test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
    const name = w === 390 ? "390" : "844x390";

    test("a line not drawn stays in view beside the count", async ({ page }) => {
      await billMap(page, LINE_GAP);
      await expect(page.getByText(GAP_TEXT)).toBeVisible();
      await expect(page.getByText("Drawn from the records alone, without the model")).toBeHidden();
      test.info().annotations.push({ type: `map height at ${w} by ${h}, a line not drawn`, description: `${Math.round(await mapHeight(page))} px` });
      await oneRow(page);
      expect(await sideways(page)).toBe(false);
      await page.screenshot({ path: `${SHOTS}/task3-fix-${name}-gap.png` });
    });

    test("a ranking lda.gov answered only in part stays in view beside the count", async ({ page }) => {
      await billMap(page, PARTIAL);
      await expect(page.getByText(/lda\.gov was busy/)).toBeVisible();
      await expect(page.getByText("Drawn from the records alone, without the model")).toBeHidden();
      const height = await mapHeight(page);
      test.info().annotations.push({ type: `map height at ${w} by ${h}, a partial ranking`, description: `${Math.round(height)} px` });
      await oneRow(page);
      // Before the shared row: 250 px upright, 12 px sideways (fix round 1). The row gives back at least 40 px.
      expect(height).toBeGreaterThanOrEqual((w === 390 ? 250 : 12) + 40);
      expect(await sideways(page)).toBe(false);
      await page.screenshot({ path: `${SHOTS}/task3-fix-${name}-partial.png` });
    });

    test("other client records not drawn: that clause stays in view beside the count, the method words fold", async ({ page }) => {
      await billMap(page);
      await expect(page.getByText(OTHERS_TEXT, { exact: true })).toBeVisible();
      await expect(page.getByText(/ranked in groups of similar names/)).toBeHidden();
      test.info().annotations.push({ type: `map height at ${w} by ${h}, others not drawn`, description: `${Math.round(await mapHeight(page))} px` });
      await oneRow(page);
      expect(await sideways(page)).toBe(false);
      await page.screenshot({ path: `${SHOTS}/task3-fix3-${name}-others.png` });
    });

    test("only 4 of the 14 ranked records drawn: the whole ranking sentence stays in view", async ({ page }) => {
      await billMap(page, PART_DRAWN);
      await expect(page.getByText(/^4 of the 14 companies and groups on the forms/)).toBeVisible();
      await expect(page.getByText("Drawn from the records alone, without the model")).toBeHidden();
      test.info().annotations.push({ type: `map height at ${w} by ${h}, 4 of the 14 drawn`, description: `${Math.round(await mapHeight(page))} px` });
      await oneRow(page);
      expect(await sideways(page)).toBe(false);
      await page.screenshot({ path: `${SHOTS}/task3-fix3-${name}-part-drawn.png` });
    });
  });
}

test.describe("844 by 390, touch (a phone held sideways)", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test("the compact bar is one row and the map is at least 160 px tall at peek", async ({ page }) => {
    await billMap(page, NO_GAP);
    await expect(menuButton(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "Show the code" })).toBeHidden();
    const header = await box(page, "header");
    expect(header.height).toBeLessThanOrEqual(64);
    const height = await mapHeight(page);
    test.info().annotations.push({ type: "map height at 844 by 390, peek", description: `${Math.round(height)} px` });
    expect(height).toBeGreaterThanOrEqual(160);
    await oneRow(page);
    expect(await sideways(page)).toBe(false);
    await page.screenshot({ path: `${SHOTS}/task3-844x390-peek.png` });
  });
});

test.describe("1280 by 800, mouse", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("no Menu: Share, Show the code, Viewing as and About sit in the bar, and the status line is whole", async ({ page }) => {
    await billMap(page);
    await expect(page.getByRole("button", { name: "Menu" })).toHaveCount(0);
    for (const c of [page.getByRole("button", { name: "Share", exact: true }), page.getByRole("button", { name: "Show the code" }), page.getByRole("combobox", { name: "Viewing as" }), page.getByRole("link", { name: "About" })]) await expect(c).toBeVisible();
    await expect(page.getByRole("button", { name: "Details" })).toHaveCount(0);
    await expect(page.getByText("Drawn from the records alone, without the model")).toBeVisible();
  });
});
