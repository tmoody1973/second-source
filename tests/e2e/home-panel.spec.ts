// The home page's "New to this?" box at short and phone viewports (real-browser check, 2026-12-19): with three saved examples
// the box was taller than the map area, and a centred box too tall for its area overflowed both ends and painted over the top
// bar, hiding the ask box that its own text points to. No database or network: only the empty home page.
import { expect, test, type Page } from "@playwright/test";

/** True when the element at the centre of `selector` is that element (or inside it): nothing is drawn over it. */
const uncovered = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return top !== null && (top === el || el.contains(top));
  });

for (const [width, height] of [[1280, 700], [1280, 800], [390, 844]] as const) {
  test(`${width} by ${height}: the ask box is not covered, and the New to this box stays inside the map area`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const ask = page.getByRole("textbox", { name: /Ask a question/ });
    await expect(ask).toBeVisible();
    expect(await uncovered(page, "header input")).toBe(true);
    expect(await uncovered(page, "header button[type=submit]")).toBe(true);
    const box = page.getByText("New to this?", { exact: true });
    await expect(box).toBeVisible();
    const map = await page.getByRole("region", { name: "Map" }).boundingBox();
    const area = await box.locator("xpath=../..").boundingBox(); // the area the box sits in, which scrolls when the box is taller
    expect(Math.round(area!.y)).toBeGreaterThanOrEqual(Math.round(map!.y));
    expect(Math.round(area!.y + area!.height)).toBeLessThanOrEqual(Math.round(map!.y + map!.height));
    // Every part of the box can be reached: the last saved example scrolls into view and is not covered.
    const last = box.locator("xpath=..").getByRole("link").last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
  });
}
