// Task 6 end to end: the committee board as a reader meets it, drawn by the workspace's own Renderer from the server's statement.
// The stream is tests/fixtures/streams/committee-board-ssbk.ndjson: committeeBoardStatement on the real recordings (the four-seat
// stand-in roster of the money tests, the PAC confirmed); a unit test keeps it equal to the builder's output. The request path
// is Task 8's, so /api/ask is answered here with that stream. No model, no network, no database.
import { mkdirSync, readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const SHOTS = ".superpowers/sdd/2026-12-18-committee-board/shots";
const STREAM = readFileSync("tests/fixtures/streams/committee-board-ssbk.ndjson", "utf8");
const QUESTION = "Which Senate Banking members appear in Anthropic's money records?";
const ALPHABETICAL = ["Pete Ricketts", "Mike Rounds", "Tim Scott", "Mark R. Warner"];

/** `phone`: at phone width the panel is a bottom sheet (phone plan Task 2); a reader opens it to full before reading the board. */
async function openBoard(page: Page, phone = false) {
  await page.route("**/api/ask", (r) =>
    r.fulfill({ status: 200, contentType: "application/x-ndjson; charset=utf-8", headers: { "x-investigation-id": "3f0c9a52-6d1e-4b8a-9c2f-5e7d1a0b4c63" }, body: STREAM }),
  );
  await page.goto("/");
  // On a phone the person switch is in the top bar's Menu (phone plan Task 3).
  if (phone) await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
  await page.getByRole("combobox", { name: "Viewing as" }).selectOption("reporter"); // the stream carries the detailed wording
  if (phone) await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
  await page.getByRole("textbox", { name: /Ask a question/ }).fill(QUESTION);
  await page.keyboard.press("Enter");
  if (phone) {
    const handle = page.getByRole("button", { name: /^Side panel/ });
    await expect(page.getByTestId("bottom-sheet")).toBeVisible({ timeout: 15_000 });
    // peek, half, full: two presses; a third would cycle back to peek, so more than three means the sheet is not cycling
    for (let presses = 0; (await page.getByTestId("bottom-sheet").getAttribute("data-snap")) !== "full"; presses++) {
      if (presses === 3) throw new Error("the side panel sheet did not reach full after 3 presses of its handle");
      await handle.click();
    }
  }
  const board = page.getByRole("region", { name: /^Committee board:/ });
  await expect(board.getByRole("table")).toBeVisible({ timeout: 15_000 });
  await settled(page);
  return board;
}
const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
/** The whole board in one picture: a viewport tall enough that the side panel does not scroll. */
async function fullBoard(page: Page, width: number, path: string) {
  const tall = await page.getByRole("region", { name: /^Committee board:/ }).evaluate((el) => el.scrollHeight);
  await page.setViewportSize({ width, height: tall + 800 });
  await settled(page);
  await page.getByRole("region", { name: /^Committee board:/ }).screenshot({ path });
}
const seats = (page: Page) => page.locator("tbody tr th[scope=row] span:first-child").allTextContents();
const seriousOrWorse = async (page: Page, only: string) =>
  (await new AxeBuilder({ page }).include(only).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`);

test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

test("1440 wide: the board in the side panel, sorted only on request, keyboard reachable, no serious axe issue", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const board = await openBoard(page);
  expect(await seats(page)).toEqual(ALPHABETICAL);
  await expect(board.getByText("The three columns are never added.")).toBeVisible();
  await expect(board.getByText(/seats as listed by congress-legislators on \d{4}-\d{2}-\d{2}/)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/board-1440.png` });
  const fits = await board.getByRole("region", { name: /one row per seat/ }).evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(fits.scroll).toBeLessThanOrEqual(fits.client); // every column in view in the 480 px side panel at 1440

  // Keyboard only: from the question box, Tab reaches every sort button, the closed blocks and a filing link.
  await page.getByRole("textbox", { name: /Ask a question/ }).focus();
  const seen = new Set<string>();
  for (let i = 0; i < 160; i++) {
    await page.keyboard.press("Tab");
    seen.add(await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      return a ? `${a.tagName}|${a.getAttribute("aria-label") ?? a.textContent?.trim().slice(0, 60) ?? ""}` : "";
    }));
  }
  for (const want of ["SUMMARY|Is this PAC Anthropic's? A person answered yes.", "BUTTON|Sort by Member", "BUTTON|Sort by Employee gifts", "BUTTON|Sort by PAC", "BUTTON|Sort by Lobbyists' gifts", "SUMMARY|How this was counted"]) expect([...seen]).toContain(want);
  expect([...seen].some((s) => s.startsWith("A|") && s.includes("opens the filing in a new tab"))).toBe(true);
  expect([...seen].some((s) => s.startsWith("SUMMARY|Gifts to joint committees FEC links to no member"))).toBe(true);

  // A sort is a view: Enter on the PAC column orders by its own figures; Enter again is alphabetical.
  const pac = board.getByRole("button", { name: "Sort by PAC" });
  const before = await board.locator("tbody").innerText();
  await pac.focus();
  await page.keyboard.press("Enter");
  await expect(board.getByRole("status").filter({ hasText: "Sorted by PAC." })).toBeVisible();
  expect(await seats(page)).not.toEqual(ALPHABETICAL);
  await page.keyboard.press("Enter");
  expect(await seats(page)).toEqual(ALPHABETICAL);
  expect(await board.locator("tbody").innerText()).toBe(before);

  // The closed block opens from the keyboard.
  const how = board.locator("summary", { hasText: "How this was counted" });
  await how.focus();
  await page.keyboard.press("Enter");
  await expect(board.getByText("Employer as filed, with its row count")).toBeVisible();
  for (const s of await board.locator("summary").all()) if (!(await s.evaluate((e) => (e.parentElement as HTMLDetailsElement).open))) await s.click();
  expect(await seriousOrWorse(page, '[aria-label^="Committee board:"]')).toEqual([]); // with every closed block open
  await fullBoard(page, 1440, `${SHOTS}/board-1440-panel-open.png`);
  await page.setViewportSize({ width: 1440, height: 900 });

  // The same board large, in the Expand view.
  await page.getByRole("button", { name: "Expand" }).click();
  await expect(page.getByRole("dialog", { name: "Side panel" })).toBeVisible();
  await settled(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/board-1440-expanded.png` });
});

test("phone width: the table scrolls sideways inside a focusable region, the member column stays in view", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const board = await openBoard(page, true);
  await page.screenshot({ path: `${SHOTS}/board-390.png` });
  const region = board.getByRole("region", { name: /one row per seat/ });
  const wide = await region.evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(wide).toBe(true);
  // The board itself fits the phone; only its table scrolls.
  expect(await board.evaluate((el) => Math.round(el.getBoundingClientRect().right) <= window.innerWidth)).toBe(true);
  // The workspace's top bar wraps at 390 px (final review a11y): no control sits on another, none runs off the screen.
  const bar = await page.locator("header").first().evaluate((h) => {
    const boxes = [...h.querySelectorAll("button, a, select, input")].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
    const overlap = boxes.some((a, i) => boxes.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
    const ask = h.querySelector("input")?.getBoundingClientRect().width ?? 0;
    return { overlap, offscreen: boxes.some((r) => r.right > window.innerWidth + 1), askUsable: ask >= 200 };
  });
  expect(bar).toEqual({ overlap: false, offscreen: false, askUsable: true });
  await region.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  const seat = board.locator("tbody tr th[scope=row]").first();
  const [r, s] = await Promise.all([region.boundingBox(), seat.boundingBox()]);
  expect(Math.round(s!.x)).toBeGreaterThanOrEqual(Math.round(r!.x) - 1); // sticky: still at the left edge after scrolling
  // Nothing scrolled under the member column shows through it: every point of each seat cell belongs to that cell.
  const leaks = await board.locator("tbody tr th[scope=row]").evaluateAll((ths) =>
    ths.flatMap((th) => {
      const b = th.getBoundingClientRect();
      const out: string[] = [];
      for (let y = b.top + 4; y < b.bottom - 4; y += 6)
        for (const x of [b.left + 4, b.right - 4]) {
          const hit = document.elementFromPoint(x, y);
          if (hit && !th.contains(hit)) out.push(`${th.textContent?.slice(0, 12)} @${Math.round(x)},${Math.round(y)}: ${hit.tagName} ${hit.textContent?.slice(0, 20)}`);
        }
      return out;
    }),
  );
  expect(leaks).toEqual([]);
  expect(await seriousOrWorse(page, '[aria-label^="Committee board:"]')).toEqual([]);
  await region.evaluate((el) => el.scrollTo({ left: 0 }));
  await fullBoard(page, 390, `${SHOTS}/board-390-panel.png`);
  await region.evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
  await page.getByRole("region", { name: /^Committee board:/ }).screenshot({ path: `${SHOTS}/board-390-panel-scrolled.png` });
});
