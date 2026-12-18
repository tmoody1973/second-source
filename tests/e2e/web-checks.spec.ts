// Task 28, end to end on recorded replies: the web searches Monid serves, as a reader sees them. The Anthropic run of
// 2026-12-17 (tests/fixtures/streams/task-27): the first answer, the tap on Continental Strategy and its panel, the news
// search and the "Check against the filings" reply that reached MATCHES, all as the live server sent them. The S. 1367 bill
// run (tests/fixtures/streams/bill-s1367.ndjson) for the member card. No model, no Monid call, no source call: every request
// the page makes is answered here, and any other /api/tools call fails the test.
// Needs a build with MONID_API_KEY and WEB_RESULT_SECRET set, or the web buttons are not drawn (task-27-report.md).
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const SHOTS = ".superpowers/sdd/2026-12-14-phase-1-demo-slice";
const T27 = "tests/fixtures/streams/task-27";
const NDJSON = "application/x-ndjson; charset=utf-8";
const INV = "dc89de26-22f8-4fcc-a607-ddc4d23bcd77";
const text = (p: string) => readFileSync(p, "utf8");
const json = (p: string) => JSON.parse(text(p)) as Record<string, unknown>;
const NEWS = json(`${T27}/2-anthropic-news-firm-and-client.json`);
const CHECK = json(`${T27}/2-anthropic-check-cryptobriefing.json`);
/** Test variant of the recorded news reply: the same search, answered with nothing. */
const NONE = { ...NEWS, status: "none", results: [] };
const STORY = "Anthropic pays $740,000 to lobbying firm linked to Rubio";
const aside = (page: Page) => page.getByRole("complementary", { name: "Side panel" });

/** Serves the recorded Anthropic run; `tools` answers /api/tools by tool name and records each call. */
async function anthropic(page: Page, tools: Record<string, unknown>): Promise<string[]> {
  const called: string[] = [];
  await page.route("**/api/ask", (r) => {
    const kind = (r.request().postDataJSON() as { kind: string }).kind;
    return r.fulfill({ status: 200, contentType: NDJSON, headers: { "x-investigation-id": INV }, body: text(`${T27}/${kind === "first_answer" ? "2-anthropic-ask" : "2-anthropic-tap-panel"}.ndjson`) });
  });
  await page.route("**/api/tap", (r) => r.fulfill({ status: 200, contentType: NDJSON, body: text(`${T27}/2-anthropic-tap-continental.ndjson`) }));
  await page.route("**/api/tools/**", (r) => {
    const name = new URL(r.request().url()).pathname.split("/").at(-1)!;
    called.push(name);
    return name in tools ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(tools[name]) }) : r.fulfill({ status: 500, body: `unexpected ${name}` });
  });
  await page.goto("/");
  return called;
}

async function openContinental(page: Page, person: "reporter" | "broadcast" = "reporter") {
  await page.getByRole("combobox", { name: "Viewing as" }).selectOption(person);
  await page.getByRole("textbox", { name: /Ask a question/ }).fill("Who lobbies for Anthropic?");
  await page.keyboard.press("Enter");
  const box = page.getByRole("button", { name: /^CONTINENTAL STRATEGY, LLC/ });
  await expect(box).toHaveCount(1, { timeout: 20_000 });
  await box.focus(); // a box can sit a pan away from the fitted view (demo-path.spec.ts)
  await page.keyboard.press("Enter");
  await expect(aside(page)).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
}

async function reported(page: Page) {
  await page.getByRole("tab", { name: "Outside the filings" }).click();
  await page.getByRole("button", { name: "Has this been reported?" }).click();
}

test.beforeEach(async ({ page }) => page.setViewportSize({ width: 1440, height: 900 }));

test("MATCHES: each result is a dated web result via Monid; the check is computed in code against the filings", async ({ page }) => {
  const called = await anthropic(page, { web_coverage: NEWS, check_article: CHECK });
  await openContinental(page);
  await reported(page);
  const story = aside(page).getByRole("listitem").filter({ hasText: STORY });
  await expect(story).toContainText("2026-11-17 · Web result · via Monid");
  await expect(aside(page).getByText("Searched with Exa via Monid · 2.4 s · $0.004")).toBeVisible();
  await story.getByRole("button", { name: `Check against the filings: ${STORY}` }).click();
  await expect(story.getByText("Matches", { exact: true })).toBeVisible();
  await expect(story.getByText(/^\$740,000: a sum computed here of 6 reports/)).toBeVisible();
  await expect(story.getByRole("link", { name: /opens the filing/ })).toHaveCount(6);
  await expect(story.getByText(/via Monid .* compared in code, no model$/)).toBeVisible();
  await expect(story.getByText(/saved reading/)).toHaveCount(0); // a live check is not labelled as saved
  await story.getByText("Matches", { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/task-28-check-matches.png` });
  expect(called).toEqual(["web_coverage", "check_article"]);
});

test("no result: the news search says no news results found, and could not check is never said as none", async ({ page }) => {
  const called = await anthropic(page, { web_coverage: NONE });
  await openContinental(page);
  await reported(page);
  await expect(aside(page).getByText("No news results found", { exact: true })).toBeVisible();
  await expect(aside(page).getByText(`Searched: ${NEWS.query as string}`)).toBeVisible();
  await expect(aside(page).getByRole("button", { name: /Check against the filings/ })).toHaveCount(0);
  await expect(aside(page).getByText(/Could not check/)).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/task-28-check-no-result.png` });
  expect(called).toEqual(["web_coverage"]);
});

test("broadcast: the large panel has no web buttons, and no web call is made", async ({ page }) => {
  const called = await anthropic(page, { web_coverage: NEWS, check_article: CHECK });
  await openContinental(page, "broadcast");
  await expect(aside(page).locator('[data-size="large"]').first()).toBeVisible();
  await expect(page.getByRole("tab", { name: "Outside the filings" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Has this been reported\?|Check against the filings/ })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/task-28-broadcast-no-check.png` });
  expect(called).toEqual([]);
});

/** The member_said reply the server builds from the recorded Monid answers (tests/unit/api/member-said.test.ts asserts it). */
function coonsReply() {
  const site = (json("tests/fixtures/web/monid-exa-coons-site.json").body as { output: { results: { title: string; url: string; publishedDate: string }[] } }).output.results;
  const release = site.find((r) => r.publishedDate.startsWith("2025-04-09") && /NO FAKES/i.test(r.title))!;
  const ran = (tool: string, ms: number, costUsd: number) => ({ tool, viaMonid: true, ms, costUsd, ok: true });
  return {
    member: "Sen. Christopher A. Coons",
    bill: "S. 1367",
    since: "2025-04-09",
    posts: { status: "none", handle: "ChrisCoons", items: [], read: { count: 4, from: "2026-12-17", to: "2026-12-17", partial: true }, ran: ran("Crawl4AI", 8700, 0.00031) },
    site: { status: "ok", domain: "coons.senate.gov", hits: [{ title: release.title, url: release.url, domain: "coons.senate.gov", date: "2025-04-09" }], ran: ran("Exa", 4800, 0.004) },
    news: { status: "none", hits: [], ran: ran("Exa", 4600, 0.004) },
    savedAt: null,
  };
}

async function billRun(page: Page, person: "reporter" | "broadcast"): Promise<string[]> {
  const called: string[] = [];
  await page.route("**/api/ask", (r) => r.fulfill({ status: 200, contentType: NDJSON, headers: { "x-investigation-id": "61895de7-2676-4bbd-8e06-877e8419b2d0" }, body: text("tests/fixtures/streams/bill-s1367.ndjson") }));
  await page.route("**/api/tools/**", (r) => {
    const name = new URL(r.request().url()).pathname.split("/").at(-1)!;
    called.push(name);
    return name === "member_said" ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(coonsReply()) }) : r.fulfill({ status: 500, body: `unexpected ${name}` });
  });
  await page.goto("/");
  await page.getByRole("combobox", { name: "Viewing as" }).selectOption(person);
  await page.getByRole("textbox", { name: /Ask a question/ }).fill("Who lobbied on the NO FAKES Act (S. 1367)?");
  await page.keyboard.press("Enter");
  await expect(aside(page)).toHaveAttribute("aria-busy", "false", { timeout: 30_000 });
  await aside(page).getByRole("button", { name: /Coons/ }).first().click();
  await expect(aside(page).getByRole("heading", { name: "Sen. Christopher A. Coons" })).toBeVisible();
  return called;
}

test("member card: none found is said plainly, with the window read, the handle, and via Monid on each result", async ({ page }) => {
  const called = await billRun(page, "reporter");
  await aside(page).getByRole("button", { name: "What is Coons saying about this bill?" }).click();
  const x = aside(page).getByRole("region", { name: "Their posts on X (@ChrisCoons)" });
  await expect(x).toContainText("No recent posts found about this bill.");
  await expect(x).toContainText("Only posts dated on or after 2025-04-09, the day S. 1367 was introduced, are used.");
  await expect(x).toContainText("X returned nothing older than 2026-12-17, so posts from 2025-04-09 until 2026-12-17 were not read.");
  await expect(x).toContainText("Matched by handle");
  await expect(aside(page).getByRole("region", { name: "Their official website (coons.senate.gov)" })).toContainText("2025-04-09 · Web result · via Monid");
  await x.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/task-28-member-said.png` });
  expect(called).toEqual(["member_said"]);
});

test("member card in broadcast: no web button", async ({ page }) => {
  const called = await billRun(page, "broadcast");
  await expect(aside(page).locator('[data-size="large"]').first()).toBeVisible();
  await expect(aside(page).getByRole("button", { name: /What is Coons saying/ })).toHaveCount(0);
  expect(called).toEqual([]);
});
