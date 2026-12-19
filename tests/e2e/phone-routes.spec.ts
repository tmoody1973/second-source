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
const CI = Boolean(process.env.CI);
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

/** The pannable world of the map: React Flow draws every box, edge and label inside this layer and the person pans it, so boxes
 *  past the screen edge are the map working, however they are positioned. Named allowance 1. */
const WORLD = ".react-flow__viewport";
/** Boxes that scroll their own content sideways, by name. Whatever sits inside scrolls with them. Named allowance 2. */
const SCROLL_BOXES: Record<string, string> = {
  "the committee board's table box": "[aria-label$='one row per seat']",
  "the per-quarter bars": "[aria-label='Lobbying forms per quarter']",
  "a code block": "pre",
};
/** Named allowance 3: the map canvas clips (overflow hidden) what is outside it, and a one-line `truncate` clips its text with an
 *  ellipsis if the clip itself ends on screen. Static content inside them is cut off, not overflowing. But `position: fixed` (and
 *  absolute chrome) can escape a clip, so inside these two every fixed or absolute element is still measured against the screen. */
const CANVAS = ".react-flow";

type Reading = { doc: number; body: number; offenders: string[]; cutHeadings: string[] };
// `screen`: the width the phone really has. Not window.innerWidth: Chromium's mobile mode widens innerWidth to fit a too-wide page,
// so a page that scrolls sideways would measure itself against its own width and pass.
const read = (page: Page, screen: number): Promise<Reading> =>
  page.evaluate(({ world, scrollBoxes, canvas, inner }) => {
    const scrolls = (el: Element) => { const o = getComputedStyle(el).overflowX; return o === "auto" || o === "scroll" || o === "hidden"; };
    /** "world" and "scroll": fully allowed. "clip": allowed unless it is fixed or absolute. null: no allowance. */
    const allowance = (el: Element): "world" | "scroll" | "clip" | null => {
      let clip = false;
      for (let a: Element | null = el; a; a = a.parentElement) {
        if (a.matches(world)) return "world";
        if (a === el) continue;
        if (scrolls(a) && scrollBoxes.some((sel) => a!.matches(sel))) return "scroll";
        if (a.matches(canvas) && scrolls(a)) clip = true;
        if (scrolls(a) && getComputedStyle(a).textOverflow === "ellipsis" && Math.round(a.getBoundingClientRect().right) <= inner) clip = true;
      }
      return clip ? "clip" : null;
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
      if (Math.round(r.right) <= inner) continue;
      const kind = allowance(el);
      if (kind === null) offenders.push(`past the right edge: ${label(el)}`);
      else if (kind === "clip" && (cs.position === "fixed" || cs.position === "absolute")) offenders.push(`escapes its clip (${cs.position}): ${label(el)}`);
    }
    const cutHeadings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")]
      .filter((h) => h.scrollWidth > h.clientWidth + 1 && !allowance(h) && getComputedStyle(h).display !== "none")
      .map((h) => `${label(h)} scrollWidth=${h.scrollWidth} clientWidth=${h.clientWidth}`);
    return { doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, offenders, cutHeadings };
  }, { world: WORLD, scrollBoxes: Object.values(SCROLL_BOXES), canvas: CANVAS, inner: screen });

/** The checker: every problem on the page as one line each; empty means the page fits. */
async function problemsOf(page: Page): Promise<string[]> {
  const screen = page.viewportSize()!.width;
  const r = await read(page, screen);
  return [
    ...(r.doc > screen ? [`<html> scrollWidth ${r.doc} > screen ${screen}`] : []),
    ...(r.body > screen ? [`<body> scrollWidth ${r.body} > screen ${screen}`] : []),
    ...r.offenders,
    ...r.cutHeadings.map((h) => `heading cut off: ${h}`),
  ];
}

/** One screen, checked, after its animations stop (a mid-slide Menu or sheet is not a resting state): the audit list is the failure message. */
async function expectFits(page: Page, where: string) {
  await settled(page);
  expect(await problemsOf(page), `${where} at screen width ${page.viewportSize()!.width}`).toEqual([]);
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

/** A saved example whose row is missing from this server's database skips here; on CI it fails (a skipped route proves nothing). */
function needRow(res: { status(): number } | null) {
  if (res?.status() !== 404) return;
  if (CI) throw new Error("the saved example's share row is missing from the database CI runs against");
  test.skip(true, "the example's share row is not in this database");
}

/** The side panel sheet to full: peek, half, full are two presses; a third would cycle back, so more than three means it is not cycling. */
async function raiseSheet(page: Page) {
  const handle = page.getByRole("button", { name: /^Side panel/ });
  await expect(page.getByTestId("bottom-sheet")).toBeVisible({ timeout: 15_000 });
  for (let presses = 0; (await page.getByTestId("bottom-sheet").getAttribute("data-snap")) !== "full"; presses++) {
    if (presses === 3) throw new Error("the side panel sheet did not reach full after 3 presses of its handle");
    await handle.click();
  }
}

/** The committee board, opened as phone-touch and committee-board do: ask the question, raise the sheet to full. */
async function openBoard(page: Page, stream = BOARD_STREAM) {
  await page.route("**/api/ask", (r) =>
    r.fulfill({ status: 200, contentType: NDJSON, headers: { "x-investigation-id": "3f0c9a52-6d1e-4b8a-9c2f-5e7d1a0b4c63" }, body: stream }),
  );
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
  await page.getByRole("combobox", { name: "Viewing as" }).selectOption("reporter");
  await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
  await page.getByRole("textbox", { name: /Ask a question/ }).fill(QUESTION);
  await page.keyboard.press("Enter");
  await raiseSheet(page);
  const board = page.getByRole("region", { name: /^Committee board:/ });
  await expect(board.getByRole("table")).toBeVisible({ timeout: 15_000 });
  await settled(page);
  return board;
}

/** The existing board stream grown to 12 seats, with long member names and very long committee and firm names (no network). */
function longBoardStream(): string {
  const END = 'lobbyists: {kind: "not_counted"}}]';
  return BOARD_STREAM.split("\n").map((line) => {
    if (!line) return line;
    const d = JSON.parse(line) as { type: string; text?: string };
    if (d.type !== "statements" || !d.text?.includes("[{bioguideId")) return line;
    const start = d.text.indexOf("[{bioguideId") + 1;
    const end = d.text.indexOf(END);
    if (start < 1 || end < 0) throw new Error("the board fixture's member list was not found");
    const members = d.text.slice(start, end + END.length - 1).split(/(?<=\}\}), (?=\{bioguideId:)/);
    const grown = [0, 1, 2].flatMap((k) => members.map((m) => m
      .replace(/bioguideId: "([A-Z])(\d)(\d+)"/, `bioguideId: "$1${k}$3"`)
      .replace(/name: "([^"]+)"/, `name: "$1 the Third, Ranking Member of Several Very Long Named Committees ${k}"`)
      .replace(/"([A-Z][A-Z .&']{8,})"/g, `"$1 AND THE EXTRAORDINARILY LONG NAMED JOINT FUNDRAISING COMMITTEE OF SEVERAL STATES ${k}"`)
      .replace(/ref: "fec:/g, `ref: "fec:${k}`)));
    d.text = (d.text.slice(0, start) + grown.join(", ") + d.text.slice(end + END.length - 1)).replace("4 seats as listed", "12 seats as listed");
    return JSON.stringify(d);
  }).join("\n");
}

const widths = [[390, 844], [430, 932], [844, 390]] as const;

// Negative controls: the checker must REPORT these. If it is changed so they pass, it has gone blind.
test.describe("the checker itself", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const doc = (body: string) => `<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body style="margin:0">${body}</body></html>`;

  test("reports a 2000 px wide page even though the mobile viewport grows to fit it", async ({ page }) => {
    await page.setContent(doc('<div style="width:2000px;height:10px">wide</div>'));
    const problems = await problemsOf(page);
    expect(problems.join("\n")).toContain("<html> scrollWidth");
    expect(problems.join("\n")).toContain("past the right edge");
  });

  test("reports a position:fixed child that pokes out of a .react-flow canvas", async ({ page }) => {
    await page.setContent(doc('<div class="react-flow" style="position:relative;overflow:hidden;width:300px;height:100px"><div class="react-flow__controls" style="position:fixed;left:0;top:0;width:2000px;height:10px">chrome</div></div>'));
    expect((await problemsOf(page)).join("\n")).toContain("escapes its clip (fixed)");
  });

  test("allows a wide absolute box in the pannable world, a wide table in its scroll box, and an ellipsis clip that ends on screen", async ({ page }) => {
    await page.setContent(doc(`<div class="react-flow" style="position:relative;overflow:hidden;width:300px;height:100px"><div class="react-flow__viewport" style="position:absolute;left:0;top:0;width:2000px"><div class="react-flow__node" style="position:absolute;left:600px;width:300px;height:20px">box</div></div></div>
      <div role="region" aria-label="x: one row per seat" style="overflow-x:auto;width:300px"><table style="width:900px"><tr><td>wide</td></tr></table></div>
      <p style="width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><span>a long line of text that will not fit in two hundred pixels at all</span></p>`));
    expect(await problemsOf(page)).toEqual([]);
  });
});

for (const [w, h] of widths) {
  test.describe(`${w} by ${h}, touch`, () => {
    test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });

    test("home, /learn, /about and /presenter fit the screen", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("banner")).toBeVisible();
      await expectFits(page, "/");
      await page.goto("/learn");
      await expect(page.getByRole("region", { name: /Step 1/ })).toBeVisible();
      await expectFits(page, "/learn");
      await page.goto("/about");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectFits(page, "/about");
      // /presenter renders its key form without any secret (GET only shows a password field), so it is audited like the rest.
      await page.goto("/presenter");
      await expect(page.getByLabel("Presenter key")).toBeVisible();
      await expectFits(page, "/presenter");
    });

    test("the topic picker's result fits, and its two buttons wrap instead of overflowing", async ({ page }) => {
      await page.route("**/api/learn/topic", (r) => r.fulfill({ json: TOPIC }));
      await page.goto("/learn?topic=digital%20replicas");
      const show = page.getByRole("link", { name: /Show on the map, H\.R\. 9999/ });
      await expect(show).toBeVisible();
      await expectFits(page, "topic picker result");
      for (const button of [show, page.getByRole("button", { name: /^Walk through H\.R\. 9999/ })]) {
        const box = (await button.boundingBox())!;
        expect(box.x, "left edge").toBeGreaterThanOrEqual(0);
        expect(Math.round(box.x + box.width), "right edge").toBeLessThanOrEqual(w);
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
      await expectFits(page, "bill map");
      await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
      await expectFits(page, "bill map, Menu open");
      await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
      await page.getByRole("button", { name: "Walk me through this" }).click();
      await expect(page.getByRole("dialog", { name: "Walk me through this" })).toBeVisible();
      await expectFits(page, "bill map, Walk me through this dialog");
    });

    test("Show the code, opened over the side panel, fits", async ({ page }) => {
      await stubBillMap(page);
      await page.goto("/?bill=s1367-119");
      await expect(page.locator(".react-flow__node")).toHaveCount(22, { timeout: 30_000 });
      await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
      await page.getByRole("button", { name: "Show the code" }).click();
      await raiseSheet(page);
      const drawer = page.getByRole("region", { name: "The code" });
      await expect(drawer).toBeVisible();
      await expect(drawer.getByRole("listitem").first()).toBeVisible();
      await expectFits(page, "Show the code");
      // What scrolls where: the drawer prints statements as wrapped text in buttons (no <pre>), so nothing in it needs a sideways box.
      const m = await drawer.evaluate((el) => {
        const body = el.querySelector<HTMLElement>("[aria-label=Statements]")!;
        return { pre: el.querySelectorAll("pre").length, bodyScroll: body.scrollWidth, bodyClient: body.clientWidth, right: Math.round(el.getBoundingClientRect().right) };
      });
      test.info().annotations.push({ type: "Show the code", description: `pre elements ${m.pre}; statements box scrollWidth ${m.bodyScroll}, clientWidth ${m.bodyClient}; drawer right ${m.right}` });
      expect(m.right).toBeLessThanOrEqual(w);
      expect(m.bodyScroll, "the statements wrap: no sideways scroll inside the drawer").toBeLessThanOrEqual(m.bodyClient);
    });

    for (const [label, stream, seats] of [["the committee board", undefined, 4], ["a committee board of 12 seats with very long names", longBoardStream(), 12]] as const) {
      test(`${label} fits, and its table scrolls inside its own box`, async ({ page }) => {
        const board = await openBoard(page, stream);
        await expectFits(page, label);
        await expect(board.locator("tbody tr")).toHaveCount(seats);
        if (seats === 12) expect(await board.getByText(/the Third, Ranking Member of Several Very Long Named Committees/).count(), "the long names reached the page").toBeGreaterThanOrEqual(12);
        const box = board.locator("[aria-label$='one row per seat']");
        await expect(box).toBeVisible();
        const m = await box.evaluate((el) => ({ overflowX: getComputedStyle(el).overflowX, scroll: el.scrollWidth, client: el.clientWidth, left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right }));
        test.info().annotations.push({ type: `board table box (${label})`, description: `scrollWidth ${m.scroll}, clientWidth ${m.client}` });
        expect(m.overflowX).toBe("auto");
        expect(Math.round(m.left), "the box itself starts on the screen").toBeGreaterThanOrEqual(0);
        expect(Math.round(m.right), "the box itself ends on the screen").toBeLessThanOrEqual(w);
        // On a portrait phone the table is wider than its box, so it scrolls inside it; at 844 it may just fit.
        if (w < 768) expect(m.scroll, "the table is wider than its box").toBeGreaterThan(m.client);
        else expect(m.scroll).toBeGreaterThanOrEqual(m.client);
      });
    }

    for (const [i, example] of EXAMPLES.entries()) {
      test(`saved example ${i + 1} (/s/<id>) fits`, async ({ page }) => {
        needRow(await page.goto(`/s/${example.shareId}`));
        await expect(page.getByRole("banner").getByRole("button", { name: "Menu" })).toBeVisible();
        if (i === 1) {
          // "No records found, and nothing drawn" (EXAMPLES[1].shows): this copy has no map and no sheet by design; wait for its home-style panel.
          await expect(page.getByText(/or open a saved example/i)).toBeVisible({ timeout: 30_000 });
          expect(await page.locator(".react-flow__node").count(), "a no-result copy draws nothing").toBe(0);
        } else {
          // The map and the side panel sheet are the heavy parts: measure only once both are on screen.
          await expect(page.locator(".react-flow__node").first()).toBeVisible({ timeout: 30_000 });
          await expect(page.getByRole("button", { name: /^Side panel/ })).toBeVisible({ timeout: 30_000 });
        }
        await expectFits(page, `/s/${example.shareId}`);
      });
    }
  });
}
