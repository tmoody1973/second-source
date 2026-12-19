// The home page's "New to this?" box at short, tall and phone viewports (real-browser check, 2026-12-19). With three saved
// examples the box was taller than the map area, and a centred box too tall for its area overflowed both ends and painted over
// the top bar, hiding the ask box that its own text points to. At 390 px the 400px side panel also left the map 0px wide, so the
// box had nowhere to be drawn. No database or network: only the empty home page.
import { expect, test, type Page } from "@playwright/test";

/** True when the element at the centre of `selector` is that element (or inside it): nothing is drawn over it. */
const uncovered = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return top !== null && (top === el || el.contains(top));
  });

const heading = (page: Page) => page.getByText("New to this?", { exact: true });
/** The box is the heading's parent; the area it sits in (and scrolls in) is the box's parent. */
const box = (page: Page) => heading(page).locator("xpath=..");

for (const [width, height] of [[1280, 700], [1280, 800], [390, 844]] as const) {
  test(`${width} by ${height}: the ask box is not covered, and the New to this box is in view inside the map area`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.getByRole("textbox", { name: /Ask a question/ })).toBeVisible();
    await expect.poll(() => uncovered(page, "header input")).toBe(true);
    await expect.poll(() => uncovered(page, "header button[type=submit]")).toBe(true);
    // The heading is drawn, all of it, and the box lies across the map's width, not off to one side of it.
    await expect(heading(page)).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => uncovered(page, "main p.font-display")).toBe(true);
    const [map, b] = await Promise.all([page.getByRole("region", { name: "Map" }).boundingBox(), box(page).boundingBox()]);
    expect(map!.width).toBeGreaterThan(300);
    expect(Math.round(b!.x)).toBeGreaterThanOrEqual(Math.round(map!.x));
    expect(Math.round(b!.x + b!.width)).toBeLessThanOrEqual(Math.round(map!.x + map!.width));
    // Every part of the box can be reached: the last saved example scrolls fully into view.
    const last = box(page).getByRole("link").last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 0.99 });
  });
}

test("1440 by 1400: when the box fits it is centred in the map area, with about as much space above as below", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1400 });
  await page.goto("/");
  await expect(heading(page)).toBeVisible();
  const [area, b] = await Promise.all([box(page).locator("xpath=..").boundingBox(), box(page).boundingBox()]);
  const above = b!.y - area!.y;
  const below = area!.y + area!.height - (b!.y + b!.height);
  expect(above).toBeGreaterThan(24);
  expect(Math.abs(above - below)).toBeLessThanOrEqual(2);
});
