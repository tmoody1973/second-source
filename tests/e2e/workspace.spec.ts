// The workspace end to end, on the recorded streams in tests/fixtures/streams (made from Phase 0 replies by the real pipeline,
// tests/unit/workspace/streams.test.ts). /api/ask and /api/tap are served from those files: no model, no network, no database.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const QUESTION = "Who started lobbying on AI bills this year?";
const INV = "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11";
const ndjson = (name: string) => readFileSync(`tests/fixtures/streams/${name}.ndjson`, "utf8");
const FIRST_NODE = /^DLA PIPER LLP \(US\)/;

async function serveFixtures(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route("**/api/ask", async (route) => {
    const body = route.request().postDataJSON() as { kind: string; nodeId?: string };
    asked.push(`ask:${body.kind}:${body.nodeId ?? ""}`);
    const file = body.kind === "first_answer" ? "first-answer" : "panel-invariant";
    await route.fulfill({ status: 200, contentType: "application/x-ndjson; charset=utf-8", headers: { "x-investigation-id": INV }, body: ndjson(file) });
  });
  await page.route("**/api/tap", async (route) => {
    asked.push(`tap:${(route.request().postDataJSON() as { nodeId: string }).nodeId}`);
    await route.fulfill({ status: 200, contentType: "application/x-ndjson; charset=utf-8", body: ndjson("tap-invariant") });
  });
  return asked;
}

async function askDemo(page: Page): Promise<number> {
  await page.goto("/");
  const answered = page.waitForResponse("**/api/ask");
  await page.getByRole("textbox", { name: /Ask a question/ }).fill(QUESTION);
  await page.keyboard.press("Enter");
  await answered;
  return Date.now();
}

/** The smallest text on any map box as drawn: its CSS font-size times the map's zoom. */
const smallestBoxText = (page: Page) =>
  page.evaluate(() => {
    const viewport = document.querySelector(".react-flow__viewport");
    const zoom = viewport ? new DOMMatrixReadOnly(getComputedStyle(viewport).transform).a : 1;
    const sizes = [...document.querySelectorAll(".react-flow__node span")].map((el) => parseFloat(getComputedStyle(el).fontSize) * zoom);
    return Math.min(...sizes);
  });

// Axe runs once the draw-in has finished: a box mid-fade (Task 24b) is not the contrast a person reads.
const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
const seriousOrWorse = async (page: Page) =>
  (await settled(page), await new AxeBuilder({ page }).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} (${n.failureSummary ?? ""})`).join("; ")}`);

test("typing the demo question shows the first map node within 2 s of the first event", async ({ page }) => {
  await serveFixtures(page);
  const firstEvent = await askDemo(page);
  await expect(page.getByRole("button", { name: FIRST_NODE })).toBeVisible({ timeout: 2000 });
  expect(Date.now() - firstEvent).toBeLessThan(2000);
  await expect(page.getByRole("button", { name: FIRST_NODE })).toBeInViewport(); // the map fits what it draws (finding 1)
  await expect(page.getByText("Map · 8 of 12 nodes shown · 0 leads")).toBeVisible(); // top 6 organizations; the header matches the screen
  await expect(page.getByRole("heading", { name: "New AI-related registrations, 2026" })).toBeVisible();
});

test("tapping a node shows a new branch and a different panel", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); // the design size (mockup 01); at zoom 1 the tail of a long branch is a pan away
  const asked = await serveFixtures(page);
  await askDemo(page);
  await expect(page.getByRole("heading", { name: "New AI-related registrations, 2026" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^ASHLEY O'SULLIVAN/ })).toHaveCount(0);
  await page.getByRole("button", { name: /^INVARIANT LLC/ }).click();
  await expect(page.getByRole("button", { name: /^ASHLEY O'SULLIVAN/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^ASHLEY O'SULLIVAN/ })).toBeInViewport({ ratio: 0.99 }); // the tap branch is in view, not below the fold
  await expect(page.getByRole("button", { name: /^INVARIANT LLC/ })).toBeInViewport({ ratio: 0.99 }); // the tapped box stays in view with its branch
  expect(await smallestBoxText(page)).toBeGreaterThanOrEqual(12); // and stays readable: DESIGN.md's 12px floor, after the map's zoom (I1)
  await expect(page.getByRole("heading", { name: "Invariant LLC Filings" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "New AI-related registrations, 2026" })).toHaveCount(0);
  await expect(page.getByText("Map · 14 of 18 nodes shown · 0 leads")).toBeVisible();
  expect([...asked].sort()).toEqual(["ask:first_answer:", "ask:panel:registrant:314237", "tap:registrant:314237"]); // map and panel started together
});

test("the page has no serious or critical axe violations, empty, answered and tapped", async ({ page }) => {
  await serveFixtures(page);
  await page.goto("/");
  expect(await seriousOrWorse(page)).toEqual([]);
  await askDemo(page);
  await expect(page.getByRole("button", { name: FIRST_NODE })).toBeVisible();
  expect(await seriousOrWorse(page)).toEqual([]);
  await page.getByRole("button", { name: /^INVARIANT LLC/ }).click();
  await expect(page.getByRole("heading", { name: "Invariant LLC Filings" })).toBeVisible();
  expect(await seriousOrWorse(page)).toEqual([]);
});

test("Tab reaches every map node, and Enter opens its panel", async ({ page }) => {
  await serveFixtures(page);
  await askDemo(page);
  const nodes = page.locator("button[data-kind]");
  // The map shows the top 6 of its 8 organizations; the rest are one press away (Task 24a, rule 4).
  await page.getByRole("button", { name: "+ 2 more organizations" }).click();
  await expect(nodes).toHaveCount(12);
  const want = new Set(await nodes.evaluateAll((bs) => bs.map((b) => b.textContent ?? "")));
  const reached = new Set<string>();
  await page.getByRole("textbox", { name: /Ask a question/ }).focus();
  for (let i = 0; i < 120 && reached.size < want.size; i++) {
    await page.keyboard.press("Tab");
    const text = await page.evaluate(() => (document.activeElement?.hasAttribute("data-kind") ? document.activeElement.textContent : null));
    if (text) reached.add(text);
  }
  expect([...want].filter((t) => !reached.has(t))).toEqual([]);
  await page.getByRole("button", { name: /^INVARIANT LLC/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Invariant LLC Filings" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^INVARIANT LLC/ })).toHaveAttribute("aria-pressed", "true");
});

// Job C (2026-12-17): the owner clicked into the box holding the last question, typed a new one and got both run together.
test("clicking or tabbing into the ask box selects the last question, so typing replaces it", async ({ page }) => {
  await serveFixtures(page);
  await askDemo(page);
  const box = page.getByRole("textbox", { name: /Ask a question/ });
  await expect(box).toHaveValue(QUESTION);
  await page.locator("button[data-kind]").first().focus(); // focus leaves the box
  await box.click();
  await page.keyboard.type("Who lobbied on H.R. 10227?");
  await expect(box).toHaveValue("Who lobbied on H.R. 10227?");
  await page.locator("button[data-kind]").first().focus();
  await page.keyboard.press("Shift+Tab");
  for (let i = 0; i < 60 && !(await box.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Shift+Tab");
  await page.keyboard.type("S. 1367");
  await expect(box).toHaveValue("S. 1367");
});

test("1440 by 900 screenshot on the fixture streams", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await serveFixtures(page);
  await askDemo(page);
  await page.getByRole("button", { name: /^INVARIANT LLC/ }).click();
  await expect(page.getByRole("heading", { name: "Invariant LLC Filings" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^ASHLEY O'SULLIVAN/ })).toBeVisible();
  const topBar = await page.locator("header").first().boundingBox();
  expect(topBar?.height).toBe(64);
  const panel = await page.getByRole("complementary", { name: "Side panel" }).boundingBox();
  expect(panel?.width).toBe(480);
  await page.screenshot({ path: process.env.SCREENSHOT_PATH ?? test.info().outputPath("workspace-1440x900.png") });
});

// The CHIPS run (2026-12-17): lda.gov too busy to answer every page. tests/fixtures/streams/partial-busy.ndjson is the real card
// pipeline (billStages, streamCard) over S. 1367's recorded Congress.gov record and lda.gov's own pages of 2026-12-17, with one
// change: page 3 of "S. 1367" in 2025, and the amendment lookups after it, answered 429. The bars count what was read; the
// card, the working list and the status line say lda.gov was busy, and nothing claims the full count.
test("a bill count lda.gov was too busy to finish: bars of what was read, and a notice that it is not all", async ({ page }) => {
  await page.route("**/api/ask", (route) => route.fulfill({ status: 200, contentType: "application/x-ndjson; charset=utf-8", headers: { "x-investigation-id": INV }, body: ndjson("partial-busy") }));
  await page.goto("/");
  const answered = page.waitForResponse("**/api/ask");
  await page.getByRole("textbox", { name: /Ask a question/ }).fill("Who lobbied on the NO FAKES Act (S. 1367)?");
  await page.keyboard.press("Enter");
  await answered;
  await expect(page.getByRole("list", { name: /forms per quarter/i })).toBeVisible();
  const notice = page.getByRole("note").filter({ hasText: /lda\.gov was busy/ });
  await expect(notice).toContainText(/partway through one search/);
  await expect(notice).toContainText(/50 of its 69 results/);
  await expect(notice).toContainText(/full count is not known/);
  await expect(page.getByText(/Counted from all/)).toHaveCount(0);
  await page.getByText(/see how/).click(); // the working list, folded once the answer is done
  await expect(page.getByText(/Counted the filings that name S\. 1367 .*254 filings read; lda\.gov was busy, the rest not read/)).toBeVisible();
  if (process.env.SHOT_DIR) {
    await page.getByRole("list", { name: /forms per quarter/i }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.SHOT_DIR}/partial-1.png` });
  }
});
