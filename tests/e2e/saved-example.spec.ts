// The third saved example opened as a reader meets it, at phone width (real-browser check, 2026-12-19): the saved bar's
// "SAVED <date>" badge ran past the right edge at 390 px. This opens the real share, so it needs the database the server
// is built against to hold the example's row (the Neon dev branch; decision 065). Without that row the test is skipped.
import { expect, test } from "@playwright/test";
import { EXAMPLES } from "@/lib/examples";

const SHARE_ID = EXAMPLES[2]!.shareId;

test("phone width: the saved bar's badge and question stay inside the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const res = await page.goto(`/s/${SHARE_ID}`);
  test.skip(res?.status() === 404, "the example's share row is not in this database");
  // The phone's compact bar (phone plan Task 3) replaces the server's wide bar on the render after the page loads: measure that one.
  await expect(page.getByRole("banner").getByRole("button", { name: "Menu" })).toBeVisible();
  const badge = page.getByText(/^Saved /, { exact: false }).first();
  await expect(badge).toBeVisible();
  const box = await badge.boundingBox();
  const width = await page.evaluate(() => window.innerWidth);
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(Math.round(box!.x + box!.width)).toBeLessThanOrEqual(width);
  const question = await page.locator("header p[title]").first().boundingBox();
  expect(Math.round(question!.x + question!.width)).toBeLessThanOrEqual(width);
});
