// "Show on the map" end to end (spec 2026-12-19): from the topic picker or the walkthrough's last screen, one press opens the
// workspace at /?bill=<id>, which sends exactly one ask carrying the bill, and the map is drawn from the bill's filings with no
// model. The ask is answered with tests/fixtures/streams/bill-map-s1367.ndjson, the stream the server sent for S. 1367 in the
// one live local run on 2026-12-19 (Neon dev branch, real lda.gov and Congress.gov, no model). No network, no model, no database
// for the ask: /api/learn/topic and the saved-run reload are answered here too.
import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Page, type Request } from "@playwright/test";
import { keptEvents } from "@/lib/share/replay";
import type { StreamEvent } from "@/lib/stream/events";

const SHOTS = ".superpowers/sdd/2026-12-19-show-on-the-map/shots";
const STREAM = readFileSync("tests/fixtures/streams/bill-map-s1367.ndjson", "utf8");
const ID = "d86209bc-1932-4f94-84a1-5f3e3d9d708e"; // the live run's own investigation id
const NDJSON = "application/x-ndjson; charset=utf-8";
// The first live press, word for word: Congress.gov's bill reads ran past their 8 s wait, so nothing was drawn or saved.
const COULD_NOT_CHECK = '{"type":"could_not_check","source":"congress"}\n{"type":"done","timings":{"firstStatementsMs":null,"totalMs":8291}}\n';
const REFUSED = '{"type":"error","message":"That bill number cannot be opened here."}\n{"type":"done","timings":{"firstStatementsMs":null,"totalMs":3}}\n';
// S. 1367 as its Congress.gov record reads (the bill card in the recorded stream).
const TOPIC = {
  status: "ok", words: ["digital", "replicas"], congress: null, unread: 0,
  bills: [{ id: "s1367-119", label: "S. 1367", title: "NO FAKES Act of 2025", latest: null, sponsor: "Sen. Christopher A. Coons (D-DE)", url: "https://www.congress.gov/bill/119th-congress/senate-bill/1367", matched: "title", congress: 119, law: null }],
};
const SAVED = { question: "Who lobbied on S. 1367?", segments: [{ kind: "first", nodeId: null, person: "reporter", events: keptEvents(STREAM.trim().split("\n").map((l) => JSON.parse(l) as StreamEvent)) }] };

/** Answers the ask with `bodies` in turn (the last one repeats) and the saved-run reload; returns the asks sent and reloads read. */
function serve(page: Page, bodies: readonly string[] = [STREAM]) {
  const asks: Request[] = [];
  const reloads: string[] = [];
  void page.route("**/api/learn/topic", (r) => r.fulfill({ json: TOPIC }));
  void page.route("**/api/ask", (r) => {
    const body = bodies[Math.min(asks.length, bodies.length - 1)]!;
    asks.push(r.request());
    const drew = body === STREAM;
    return r.fulfill({ status: 200, contentType: NDJSON, headers: drew ? { "x-investigation-id": ID } : {}, body });
  });
  void page.route(`**/api/investigations/${ID}`, (r) => (reloads.push(r.request().url()), r.fulfill({ json: SAVED })));
  return { asks, reloads };
}
const boxes = (page: Page) => page.getByRole("region", { name: "Map" }).locator(".react-flow__node");
const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
const bodyOf = (r: Request) => r.postDataJSON() as Record<string, unknown>;

test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

test("1280: from the picker, Show on the map sends one ask with the bill, draws the filings' map, and a reload replays it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { asks, reloads } = serve(page);
  await page.goto("/learn?topic=digital%20replicas");
  const show = page.getByRole("link", { name: "Show on the map, S. 1367, 119th Congress" });
  await expect(show).toBeVisible();
  await expect(show).toHaveAttribute("href", "/?bill=s1367-119");
  await page.screenshot({ path: `${SHOTS}/picker-1280.png` });

  await show.click();
  await expect(page).toHaveURL(new RegExp(`/\\?i=${ID}$`)); // the bill left the address; the run's id took its place
  await expect(boxes(page)).toHaveCount(22, { timeout: 15_000 }); // 14 clients, 7 firms, the bill: the live run's 22 boxes
  expect(asks).toHaveLength(1);
  expect(bodyOf(asks[0]!)).toEqual({ kind: "first_answer", person: expect.any(String), question: "Who lobbied on S. 1367?", bill: "s1367-119" });
  // No model: the map says so, and no line of the stream is the model's.
  await expect(page.getByText("Drawn from the records alone, without the model")).toBeVisible();
  expect(STREAM).not.toMatch(/"step":"model"/);
  // A solid line's square opens its filing on lda.gov (rule 1).
  const square = page.locator(`.react-flow__edgelabel-renderer a[href*="2d801142-bd93-4f79-b639-5d47d52058cf"]`).first();
  await expect(square).toHaveAttribute("href", "https://lda.gov/filings/public/filing/2d801142-bd93-4f79-b639-5d47d52058cf/print/");
  await expect(page.locator('[data-tier="dashed"]')).toHaveCount(5); // the five "same name?" lines between client records stay dashed (rule 3)
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/bill-map-1280.png` });

  await page.reload();
  await expect(boxes(page)).toHaveCount(22, { timeout: 15_000 });
  expect(asks).toHaveLength(1); // the reload read the saved run; it did not ask again
  expect(reloads).toHaveLength(1);
  await expect(page).toHaveURL(new RegExp(`/\\?i=${ID}$`));
});

for (const [width, height] of [[1280, 800], [390, 844]] as const) {
  test(`${width}: the walkthrough's last screen links its bill to the map`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/learn"); // the saved S. 1367 walkthrough: no request
    await page.getByRole("group").getByRole("button").first().click();
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByText("Step 5 of 5")).toBeVisible();
    const show = page.getByRole("link", { name: "Show on the map, S. 1367" });
    await expect(show).toHaveAttribute("href", "/?bill=s1367-119");
    // Scrolled to mid-screen, as a reader reaches it. (Keyboard focus at 1280 x 800 leaves it under the sticky step bar, as it does
    // the screen's other two buttons: a walkthrough-wide issue reported in the Task 5 report, not this link's.)
    await show.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const box = await show.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(Math.round(box!.x + box!.width)).toBeLessThanOrEqual(width);
    // The sticky step bar does not sit over it: the point at its centre is the link itself.
    expect(await show.evaluate((el) => { const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return top !== null && el.contains(top); })).toBe(true);
    await settled(page);
    await page.screenshot({ path: `${SHOTS}/walkthrough-last-${width}.png` }); // the viewport: a full-page shot paints the sticky bar mid-page
  });
}

test("arriving at /?bill= runs exactly once, and a reload after the run does not run again", async ({ page }) => {
  const { asks } = serve(page);
  await page.goto("/?bill=s1367-119");
  await expect(page).toHaveURL(new RegExp(`/\\?i=${ID}$`));
  await expect(boxes(page)).toHaveCount(22, { timeout: 15_000 });
  await page.waitForTimeout(500); // a second effect would have sent by now
  expect(asks).toHaveLength(1);
  await page.reload();
  await expect(boxes(page)).toHaveCount(22, { timeout: 15_000 });
  expect(asks).toHaveLength(1);
});

test("a refusal reaches the screen, and the bill leaves the address", async ({ page }) => {
  const { asks } = serve(page, [REFUSED]);
  await page.goto("/?bill=s0-119");
  await expect(page.getByText("That bill number cannot be opened here.")).toBeVisible();
  expect(asks).toHaveLength(1);
  expect(bodyOf(asks[0]!).bill).toBe("s0-119");
  await expect(page).not.toHaveURL(/bill=/);
  await expect(boxes(page)).toHaveCount(0);
});

test("Try again after Congress.gov could not be checked sends the bill again, and the map draws", async ({ page }) => {
  const { asks } = serve(page, [COULD_NOT_CHECK, STREAM]);
  await page.goto("/?bill=s1367-119");
  const again = page.getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible();
  await expect(boxes(page)).toHaveCount(0); // nothing drawn, and no "no records found" (rule 5)
  await expect(page.getByText(/no records found/i)).toHaveCount(0);
  // What a judge sees on a cold first press when Congress.gov runs past its 8 s wait (the live run's first press).
  await expect(page.getByText("Could not check", { exact: true })).toBeVisible();
  await expect(page.getByText("Nothing is known yet: this is not the same as no records.")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/cold-press-could-not-check-1280.png` });
  await again.click();
  await expect(boxes(page)).toHaveCount(22, { timeout: 15_000 });
  expect(asks).toHaveLength(2);
  expect(bodyOf(asks[1]!)).toEqual(bodyOf(asks[0]!)); // the same bill press, never the model path
  expect(bodyOf(asks[1]!).bill).toBe("s1367-119");
});

test("390: the picker card and the finished map", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  serve(page);
  await page.goto("/learn?topic=digital%20replicas");
  const show = page.getByRole("link", { name: "Show on the map, S. 1367, 119th Congress" });
  await expect(show).toBeVisible();
  const card = await show.boundingBox();
  expect(card!.height).toBeGreaterThanOrEqual(44);
  expect(Math.round(card!.x + card!.width)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: `${SHOTS}/picker-390.png` });
  await show.click();
  await expect(boxes(page)).toHaveCount(22, { timeout: 15_000 });
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/bill-map-390.png` });
});

// Known and out of this feature's scope: after any question at 390 px the side panel leaves the map 0 px wide.
const PHONE_FIX = "docs/superpowers/plans/2026-12-19-phone-experience.md Task 2 (the bottom sheet and the phone map layout) fixes the 0 px map; remove test.fail when it lands";
async function phoneBillMap(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  serve(page);
  await page.goto("/?bill=s1367-119");
}
const mapRegion = (page: Page) => page.getByRole("region", { name: "Map" });

// Today's failure mode, pinned in a normal test so a crash or a broken route turns it red. DELETE this test when the phone
// plan's Task 2 lands (it will then fail on the width), and remove the test.fail below.
test("390 today: the bill map draws, and the map region is under 50 px wide (phone plan Task 2 pending)", { annotation: { type: "issue", description: PHONE_FIX } }, async ({ page }) => {
  await phoneBillMap(page);
  await expect(boxes(page)).toHaveCount(22, { timeout: 15_000 });
  await expect(mapRegion(page)).toBeAttached();
  expect((await mapRegion(page).boundingBox())!.width).toBeLessThan(50);
});

// The target. Only the layout checks sit inside the expected failure. A page that never draws returns early here, so Playwright
// reports an unexpected pass (red), never a quiet expected failure.
test.fail("390: after a bill map, the map is more than 300 px wide and the panel sits under it", { annotation: { type: "issue", description: PHONE_FIX } }, async ({ page }) => {
  await phoneBillMap(page);
  const drawn = await boxes(page).nth(21).waitFor({ state: "attached", timeout: 15_000 }).then(() => true, () => false);
  if (!drawn) return;
  const [map, panel] = await Promise.all([mapRegion(page).boundingBox(), page.getByRole("heading", { name: "Who lobbied on S. 1367?" }).boundingBox()]);
  expect(map!.width).toBeGreaterThan(300);
  expect(panel!.y).toBeGreaterThanOrEqual(map!.y + 200);
});
