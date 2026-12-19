// Task 11 end to end: a company not set up (decision 066). The streams are the server's own output (tests/unit/ask/
// committee-fixtures.test.ts keeps them equal to it): committee-employers-ssbk.ndjson is the resolver step on FEC's employer
// summary read live on 2026-12-19, with no companies set up; committee-picked-ssbk.ndjson is the board the server builds from
// the pick ANTHROPIC and ANTHROPIC PBC. /api/ask is answered here with them. No model, no network, no database.
import { mkdirSync, readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const SHOTS = ".superpowers/sdd/2026-12-18-committee-board/shots";
const LISTED = readFileSync("tests/fixtures/streams/committee-employers-ssbk.ndjson", "utf8");
const PICKED = readFileSync("tests/fixtures/streams/committee-picked-ssbk.ndjson", "utf8");
const QUESTION = "Which Senate Banking members appear in Anthropic's money records?";
const ID = "7b1e4c20-9a3d-4f6e-8b5c-2d0a9e1f3c47";

async function openPicker(page: Page, bodies: Record<string, unknown>[]) {
  await page.route("**/api/ask", (r) => {
    const body = r.request().postDataJSON() as Record<string, unknown>;
    bodies.push(body);
    return r.fulfill({ status: 200, contentType: "application/x-ndjson; charset=utf-8", headers: { "x-investigation-id": ID }, body: body.employers ? PICKED : LISTED });
  });
  await page.goto("/");
  await page.getByRole("combobox", { name: "Viewing as" }).selectOption("reporter");
  await page.getByRole("textbox", { name: /Ask a question/ }).fill(QUESTION);
  await page.keyboard.press("Enter");
  const group = page.getByRole("group", { name: "Which employer spellings count as Anthropic?" });
  await expect(group).toBeVisible({ timeout: 15_000 });
  return group;
}
const seriousOrWorse = async (page: Page, only: string) =>
  (await new AxeBuilder({ page }).include(only).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`);

test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

test("the spellings to tick come first, no board until the pick; the board is built from exactly the ticked set", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const bodies: Record<string, unknown>[] = [];
  const group = await openPicker(page, bodies);
  const anthropic = group.getByRole("checkbox", { name: "ANTHROPIC", exact: true });
  const pbc = group.getByRole("checkbox", { name: "ANTHROPIC PBC", exact: true });
  await expect(anthropic).toBeChecked();
  await expect(pbc).not.toBeChecked();
  await expect(group.getByText("1,725 gifts in the rows read (FEC may list more)")).toBeVisible();
  await expect(page.getByRole("region", { name: /^Committee board:/ })).toHaveCount(0);
  expect(await seriousOrWorse(page, "section[aria-label='Employer spellings']")).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/picker-1440.png` });

  // Every target is at least 44 px tall.
  for (const el of [await anthropic.locator("xpath=ancestor::label").boundingBox(), await page.getByRole("button", { name: "Build the board" }).boundingBox()]) expect(el!.height).toBeGreaterThanOrEqual(44);

  // Unticking everything disables the build and says why.
  await anthropic.uncheck();
  await expect(page.getByRole("button", { name: "Build the board" })).toBeDisabled();
  await expect(page.getByText("Tick at least one spelling to build the board.")).toBeVisible();

  // Keyboard only: Space ticks, Enter on the button builds.
  await anthropic.focus();
  await page.keyboard.press("Space");
  await pbc.focus();
  await page.keyboard.press("Space");
  await page.getByRole("button", { name: "Build the board" }).focus();
  await page.keyboard.press("Enter");

  const board = page.getByRole("region", { name: /^Committee board:/ });
  await expect(board.getByRole("table")).toBeVisible({ timeout: 15_000 });
  expect(bodies.at(-1)).toMatchObject({ kind: "first_answer", question: QUESTION, investigationId: ID, employers: ["ANTHROPIC", "ANTHROPIC PBC"] });
  await expect(page.getByText("The board below counts gifts filed under ANTHROPIC and ANTHROPIC PBC, the spellings picked here.")).toBeVisible();
  await expect(board.getByText(/No PAC (is )?set up for this company/).first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/picker-board-1440.png` });
});
