// Task 23 end to end: the side panel's tabs, dials and Expand view, on recorded streams (tests/unit/workspace/streams.test.ts).
// The first answer's map, then Hogan Lovells' panel as the real panel session wrote it: the server's figures and the rows
// behind them, then a fake model's root, leads and sources. No model, no network, no database.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const INV = "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11";
const SHOTS = ".superpowers/sdd/2026-12-14-phase-1-demo-slice";
const ndjson = (name: string) => readFileSync(`tests/fixtures/streams/${name}.ndjson`, "utf8");
const NDJSON = "application/x-ndjson; charset=utf-8";
const HOGAN = /^HOGAN LOVELLS/;

async function openHogan(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route("**/api/ask", async (route) => {
    const body = route.request().postDataJSON() as { kind: string; nodeId?: string };
    asked.push(`ask:${body.kind}:${body.nodeId ?? ""}`);
    await route.fulfill({ status: 200, contentType: NDJSON, headers: { "x-investigation-id": INV }, body: ndjson(body.kind === "first_answer" ? "first-answer" : "panel-hogan-figures") });
  });
  // The recorded tap stream is Invariant's: here the tap adds nothing to the map, so the map and the panel agree.
  await page.route("**/api/tap", async (route) => {
    asked.push(`tap:${(route.request().postDataJSON() as { nodeId: string }).nodeId}`);
    await route.fulfill({ status: 200, contentType: NDJSON, body: `${JSON.stringify({ type: "done" })}\n` });
  });
  await page.goto("/");
  await page.getByRole("combobox", { name: "Viewing as" }).selectOption("reporter"); // the recorded panel is the reporter's
  await page.getByRole("textbox", { name: /Ask a question/ }).fill("Who started lobbying on AI bills this year?");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Map · 8 of 12 nodes shown · 0 leads")).toBeVisible(); // the first answer has finished drawing
  const hogan = page.getByRole("button", { name: HOGAN });
  // Hogan Lovells' client is one of the two. A press while the boxes still glide to their ranked places can miss: press again.
  await expect(async () => {
    const more = page.getByRole("button", { name: "+ 2 more organizations" });
    if ((await more.count()) > 0) await more.click();
    await expect(hogan).toHaveCount(1, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await hogan.focus(); // a box can sit a pan away from the fitted view, where no click lands (demo-path.spec.ts)
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tablist", { name: "Panel sections" })).toBeVisible();
  return asked;
}

const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
const seriousOrWorse = async (page: Page, only?: string) =>
  (await settled(page), await (only ? new AxeBuilder({ page }).include(only) : new AxeBuilder({ page })).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`);
const dollars = (page: Page) => page.getByRole("complementary", { name: "Side panel" }).locator("div").filter({ has: page.getByText("Reported income and expenses", { exact: true }) }).last();

test.beforeEach(async ({ page }) => page.setViewportSize({ width: 1440, height: 900 }));

test("tabs: only those with content, a real tablist, keyboard operable", async ({ page }) => {
  await openHogan(page);
  const tabs = page.getByRole("tab");
  const names = await tabs.allTextContents();
  expect(names.filter((n) => n !== "Outside the filings")).toEqual(["Overview", "Clients", "Timeline", "Leads (7)", "Sources"]); // the web tab only with web keys; 2 leads the model wrote and 5 dropped ones the server added (rules I7)
  await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Overview" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Clients" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "Clients" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Reported dollars by client" })).toBeVisible();
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "Sources" })).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Leads (7)" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Overview" }).click();
  const panel = await page.getByRole("complementary", { name: "Side panel" }).boundingBox();
  expect(panel?.width).toBe(480);
  expect(await seriousOrWorse(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/task-23-tabs.png` });
});

test("dials: a date range and a minimum amount count the figures again, with no request; Reset; nothing left says so", async ({ page }) => {
  const asked = await openHogan(page);
  const before = asked.length;
  await expect(dollars(page)).toContainText("$100,000");
  await page.getByLabel("Posted from").fill("2026-07-01");
  await expect(dollars(page)).toContainText("$60,000");
  await expect(page.getByText("Showing 2 of 4 filings. Left out: 2 posted before 2026-07-01.")).toBeVisible();
  await page.getByRole("slider", { name: /Minimum amount/ }).fill("2");
  await expect(page.getByText("Minimum amount: $40,000")).toBeVisible();
  await expect(dollars(page)).toContainText("$40,000");
  await expect(page.getByText("Showing 1 of 4 filings. Left out: 2 posted before 2026-07-01; 1 under $40,000.")).toBeVisible();
  // The panel only: after Enter picks the box, axe has flagged a map box's text contrast (client:71744) on some runs; that is
  // the map's, outside Task 23, and reported as a concern.
  expect(await seriousOrWorse(page, "aside")).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/task-23-dials.png` });
  await page.getByLabel("Posted from").fill("2026-10-12"); // its one report is under $40,000
  await expect(page.getByText("No records found for these dates and amounts.")).toBeVisible();
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(dollars(page)).toContainText("$100,000");
  await expect(page.getByText("Showing all 4 filings.")).toBeVisible();
  expect(asked.length).toBe(before); // the dials ask the server for nothing
});

test("Expand: the same panel large as a dialog, four tiles across; Esc closes and focus returns", async ({ page }) => {
  const asked = await openHogan(page);
  const before = asked.length;
  await page.getByLabel("Posted from").fill("2026-04-01");
  await page.getByRole("tab", { name: "Timeline" }).click();
  await page.getByRole("tab", { name: "Overview" }).click();
  await page.getByRole("button", { name: "Expand" }).click();
  const dialog = page.getByRole("dialog", { name: "Side panel" });
  await expect(dialog).toBeVisible();
  expect((await dialog.boundingBox())?.width).toBeGreaterThan(1000);
  await expect(page.getByLabel("Posted from")).toHaveValue("2026-04-01");
  await expect(page.getByRole("button", { name: "Back to map" })).toBeFocused();
  const tiles = dialog.locator(".grid").filter({ has: page.getByText("Filings in these records", { exact: true }) }).locator(":scope > *");
  const tops = await tiles.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(tops.length).toBe(4);
  expect(new Set(tops).size).toBe(1); // one row of four
  expect(await seriousOrWorse(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/task-23-expanded.png` });
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true); // focus never leaves the dialog
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Expand" })).toBeFocused();
  await expect(page.getByLabel("Posted from")).toHaveValue("2026-04-01");
  await page.getByRole("button", { name: "Expand" }).click();
  await page.mouse.click(40, 450); // the backdrop, over the map
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(asked.length).toBe(before);
});

test("no Expand button on a narrow screen", async ({ page }) => {
  await openHogan(page);
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(page.getByRole("button", { name: "Expand" })).toBeHidden();
});
