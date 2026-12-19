// Phone plan Task 5: no route scrolls sideways at phone width. For every route a phone meets, at 390x844, 430x932 and 844x390
// (Chromium with isMobile and hasTouch; no WebKit here): (1) neither <html> nor <body> is wider than the screen (the viewport width, not innerWidth, which grows with a wide page); (2) no element's
// right edge is past the screen unless an ancestor named in SCROLL_BOXES scrolls it (the failure message lists tag, classes and
// the start of its text, so a red run IS the audit list); (3) no heading's text is cut off sideways. Separate tests cover the two
// picker buttons wrapping and the committee board's table scrolling inside its own box. No network, no model; the saved-board
// tests skip without their DB row (as saved-example.spec.ts does).
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { EXAMPLES } from "@/lib/examples";

const STREAM = readFileSync("tests/fixtures/streams/bill-map-s1367.ndjson", "utf8");
const BOARD_STREAM = readFileSync("tests/fixtures/streams/committee-board-ssbk.ndjson", "utf8");
const ID = "d86209bc-1932-4f94-84a1-5f3e3d9d708e";
const NDJSON = "application/x-ndjson; charset=utf-8";
const DONE = '{"type":"done","timings":{"firstStatementsMs":null,"totalMs":1}}\n';
const QUESTION = "Which Senate Banking members appear in Anthropic's money records?";
const TOPIC = {
  status: "ok", words: ["digital", "replicas"], congress: null, unread: 0,
  bills: [
    { id: "s1367-119", label: "S. 1367", title: "NO FAKES Act of 2025", latest: null, sponsor: "Sen. Christopher A. Coons (D-DE)", url: "https://www.congress.gov/bill/119th-congress/senate-bill/1367", matched: "title", congress: 119, law: null },
    { id: "hr9999-118", label: "H.R. 9999", title: "A Bill to Protect Digital Replicas of Performing Artists From Unauthorized Commercial Use Across All Fifty States", latest: null, sponsor: null, url: "https://www.congress.gov/bill/118th-congress/house-bill/9999", matched: "title", congress: 118, law: null },
  ],
};

/** The scroll boxes a long thing may legitimately sit in, by name. An element past the screen edge must have one as an ancestor. */
const SCROLL_BOXES: Record<string, string> = {
  "the map canvas (React Flow)": ".react-flow",
  "the committee board's table box": "[aria-label$='one row per seat']",
  "the per-quarter bars": "[aria-label='Lobbying forms per quarter']",
  "a code block": "pre",
};

type Reading = { doc: number; body: number; inner: number; offenders: string[]; cutHeadings: string[] };
// `screen`: the width the phone really has. Not window.innerWidth: Chromium's mobile mode widens innerWidth to fit a too-wide page,
// so a page that scrolls sideways would measure itself against its own width and pass.
const read = (page: Page, screen: number): Promise<Reading> =>
  page.evaluate(({ boxes, inner }) => {
    const scrolls = (el: Element) => { const o = getComputedStyle(el).overflowX; return o === "auto" || o === "scroll" || o === "hidden"; };
    const inBox = (el: Element) => {
      for (let a: Element | null = el.parentElement; a; a = a.parentElement) {
        if (scrolls(a) && boxes.some((sel) => a!.matches(sel))) return true;
        // A named clip, not a scroll box: a one-line `truncate` (overflow hidden + ellipsis) that itself ends on screen cuts its text with "...".
        if (scrolls(a) && getComputedStyle(a).textOverflow === "ellipsis" && Math.round(a.getBoundingClientRect().right) <= inner) return true;
      }
      return false;
    };
    const label = (el: Element) => {
      const up: string[] = [];
      for (let a = el.parentElement; a && a !== document.body && up.length < 3; a = a.parentElement) up.push(`${a.tagName.toLowerCase()}.${(a.getAttribute("class") ?? "").split(" ").slice(0, 3).join(".")}`);
      return `<${el.tagName.toLowerCase()} class="${(el.getAttribute("class") ?? "").slice(0, 80)}"> "${(el.textContent ?? "").trim().slice(0, 40)}" right=${Math.round(el.getBoundingClientRect().right)} in ${up.join(" < ")}`;
    };
    const offenders: string[] = [];
    for (const el of document.body.querySelectorAll("*")) {
      if (el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.display === "none" || cs.visibility === "hidden") continue;
      if (Math.round(r.right) > inner && !inBox(el)) offenders.push(label(el));
    }
    const cutHeadings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")]
      .filter((h) => h.scrollWidth > h.clientWidth + 1 && !inBox(h) && getComputedStyle(h).display !== "none")
      .map((h) => `${label(h)} scrollWidth=${h.scrollWidth} clientWidth=${h.clientWidth}`);
    return { doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, inner, offenders, cutHeadings };
  }, { boxes: Object.values(SCROLL_BOXES), inner: screen });

/** One screen, checked: the audit list is the failure message. */
async function expectFits(page: Page, where: string) {
  const r = await read(page, page.viewportSize()!.width);
  const problems = [
    ...(r.doc > r.inner ? [`<html> scrollWidth ${r.doc} > screen ${r.inner}`] : []),
    ...(r.body > r.inner ? [`<body> scrollWidth ${r.body} > screen ${r.inner}`] : []),
    ...r.offenders.map((o) => `past the right edge: ${o}`),
    ...r.cutHeadings.map((h) => `heading cut off: ${h}`),
  ];
  expect(problems, `${where} at screen width ${r.inner}`).toEqual([]);
}

async function stubBillMap(page: Page) {
  await page.route("**/api/ask", (r) => {
    const first = (r.request().postDataJSON() as { kind?: string }).kind === "first_answer";
    return r.fulfill({ status: 200, contentType: NDJSON, headers: first ? { "x-investigation-id": ID } : {}, body: first ? STREAM : DONE });
  });
  await page.route("**/api/tap", (r) => r.fulfill({ status: 200, contentType: NDJSON, body: DONE }));
  await page.route(`**/api/investigations/${ID}`, (r) => r.fulfill({ json: { question: "Who lobbied on S. 1367?", segments: [] } }));
}
const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));

/** The committee board, opened as phone-touch and committee-board do: ask the question, raise the sheet to full. */
async function openBoard(page: Page) {
  await page.route("**/api/ask", (r) =>
    r.fulfill({ status: 200, contentType: NDJSON, headers: { "x-investigation-id": "3f0c9a52-6d1e-4b8a-9c2f-5e7d1a0b4c63" }, body: BOARD_STREAM }),
  );
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
  await page.getByRole("combobox", { name: "Viewing as" }).selectOption("reporter");
  await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
  await page.getByRole("textbox", { name: /Ask a question/ }).fill(QUESTION);
  await page.keyboard.press("Enter");
  const handle = page.getByRole("button", { name: /^Side panel/ });
  await expect(page.getByTestId("bottom-sheet")).toBeVisible({ timeout: 15_000 });
  for (let presses = 0; (await page.getByTestId("bottom-sheet").getAttribute("data-snap")) !== "full"; presses++) {
    if (presses === 3) throw new Error("the side panel sheet did not reach full after 3 presses of its handle");
    await handle.click();
  }
  const board = page.getByRole("region", { name: /^Committee board:/ });
  await expect(board.getByRole("table")).toBeVisible({ timeout: 15_000 });
  await settled(page);
  return board;
}

for (const [w, h] of [[390, 844], [430, 932], [844, 390]] as const) {
  test.describe(`${w} by ${h}, touch`, () => {
    test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });

    test("home, /learn and /about fit the screen", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("banner")).toBeVisible();
      await expectFits(page, "/");
      await page.goto("/learn");
      await expect(page.getByRole("region", { name: /Step 1/ })).toBeVisible();
      await expectFits(page, "/learn");
      await page.goto("/about");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectFits(page, "/about");
    });

    test("the topic picker's result fits, and its two buttons wrap instead of overflowing", async ({ page }) => {
      await page.route("**/api/learn/topic", (r) => r.fulfill({ json: TOPIC }));
      await page.goto("/learn?topic=digital%20replicas");
      const show = page.getByRole("link", { name: /Show on the map, H\.R\. 9999/ });
      await expect(show).toBeVisible();
      await expectFits(page, "topic picker result");
      const inner = page.viewportSize()!.width;
      for (const button of [show, page.getByRole("button", { name: /^Walk through H\.R\. 9999/ })]) {
        const box = (await button.boundingBox())!;
        expect(box.x, "left edge").toBeGreaterThanOrEqual(0);
        expect(Math.round(box.x + box.width), "right edge").toBeLessThanOrEqual(inner);
      }
    });

    test("every walkthrough screen, 1 to 5, fits", async ({ page }) => {
      await page.goto("/learn");
      await expectFits(page, "walkthrough step 1");
      await page.getByRole("region", { name: /Step 1/ }).getByRole("button").first().click();
      for (let step = 2; step <= 5; step++) {
        await expect(page.getByRole("region", { name: new RegExp(`Step ${step}`) })).toBeVisible();
        await expectFits(page, `walkthrough step ${step}`);
        if (step < 5) await page.getByRole("button", { name: "Next" }).click();
      }
    });

    test("the bill map's arrival fits, with the Menu open and with the Walk me through this dialog", async ({ page }) => {
      await stubBillMap(page);
      await page.goto("/?bill=s1367-119");
      await expect(page.locator(".react-flow__node")).toHaveCount(22, { timeout: 30_000 });
      await settled(page);
      await expectFits(page, "bill map");
      await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
      await expectFits(page, "bill map, Menu open");
      await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
      await page.getByRole("button", { name: "Walk me through this" }).click();
      await expect(page.getByRole("dialog", { name: "Walk me through this" })).toBeVisible();
      await expectFits(page, "bill map, Walk me through this dialog");
    });

    test("the committee board fits, and its table scrolls inside its own box", async ({ page }) => {
      const board = await openBoard(page);
      await expectFits(page, "committee board");
      const box = board.locator("[aria-label$='one row per seat']");
      await expect(box).toBeVisible();
      const m = await box.evaluate((el) => ({ overflowX: getComputedStyle(el).overflowX, scroll: el.scrollWidth, client: el.clientWidth, right: el.getBoundingClientRect().right }));
      const inner = page.viewportSize()!.width;
      expect(m.overflowX).toBe("auto");
      expect(Math.round(m.right), "the box itself stays on the screen").toBeLessThanOrEqual(inner);
      // A table wider than its box scrolls in the box; a narrower one just fits. Either way the page is not wider (expectFits above).
      test.info().annotations.push({ type: "board table box", description: `scrollWidth ${m.scroll}, clientWidth ${m.client}` });
      expect(m.scroll, "table scrollWidth").toBeGreaterThan(0);
    });

    for (const [i, example] of EXAMPLES.entries()) {
      test(`saved example ${i + 1} (/s/<id>) fits`, async ({ page }) => {
        const res = await page.goto(`/s/${example.shareId}`);
        test.skip(res?.status() === 404, "the example's share row is not in this database");
        await expect(page.getByRole("banner").getByRole("button", { name: "Menu" })).toBeVisible();
        await settled(page);
        await expectFits(page, `/s/${example.shareId}`);
      });
    }
  });
}
