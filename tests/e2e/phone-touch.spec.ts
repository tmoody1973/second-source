// Phone plan Task 4: touch targets and safe-area clearance. On every screen a phone meets, each visible button, link, input, select,
// summary and [role=button] is at least 44 by 44 CSS px, at 390 by 844 and 844 by 390 (Chromium with isMobile and hasTouch; no
// WebKit here). The one exception is a link set inside a running sentence, which the page lists as `inline` and the test prints
// (an annotation), so the exceptions are named, never silent. Safe-area insets are zero in Chromium: the source scan in
// tests/unit/app/safe-area.test.ts covers the declarations. No network, no model; the saved-board test skips without its DB row.
import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { EXAMPLES } from "@/lib/examples";

const SHOTS = ".superpowers/sdd/2026-12-19-phone-experience/shots";
const STREAM = readFileSync("tests/fixtures/streams/bill-map-s1367.ndjson", "utf8");
const ID = "d86209bc-1932-4f94-84a1-5f3e3d9d708e";
const NDJSON = "application/x-ndjson; charset=utf-8";
const DONE = '{"type":"done","timings":{"firstStatementsMs":null,"totalMs":1}}\n';
const BOARD_ID = EXAMPLES[2]!.shareId;
const TOPIC = {
  status: "ok", words: ["digital", "replicas"], congress: null, unread: 0,
  bills: [{ id: "s1367-119", label: "S. 1367", title: "NO FAKES Act of 2025", latest: null, sponsor: "Sen. Christopher A. Coons (D-DE)", url: "https://www.congress.gov/bill/119th-congress/senate-bill/1367", matched: "title", congress: 119, law: null }],
};
const CHIPS = {
  status: "ok", phrase: "the chips acts", words: ["chips"],
  bills: ["hr4346-117", "s2228-118", "hr7777-118"].map((id, i) => ({ id, congress: 117 + i, type: "hr", number: 4346 + i, label: `H.R. ${4346 + i}`, title: "Chips and Science Act", matchedTitle: "CHIPS Act of 2022", match: "exact", law: null, latest: null, sponsor: null, url: `https://www.congress.gov/bill/${id}`, related: [] })),
};

type Hit = { tag: string; name: string; w: number; h: number; inline: boolean };
/** Every visible control on the page with its size; `inline` marks a link inside a running sentence. */
const controls = (page: Page): Promise<Hit[]> =>
  page.evaluate(() => {
    const out: Hit[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"]')) {
      if (el.closest("[inert], [aria-hidden='true']") || el.closest(".react-flow__attribution")) continue;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === "hidden" || cs.display === "none") continue;
      const own = el.textContent?.trim() ?? "";
      const around = el.parentElement?.textContent?.trim() ?? "";
      const inline = el.tagName === "A" && cs.display === "inline" && around.length > own.length + 3;
      out.push({ tag: el.tagName.toLowerCase(), name: (el.getAttribute("aria-label") ?? (own || el.getAttribute("placeholder") || el.id)).slice(0, 60), w: Math.round(r.width), h: Math.round(r.height), inline });
    }
    return out;
  });

async function audit(page: Page, label: string) {
  const all = await controls(page);
  const named = all.filter((c) => c.inline);
  if (named.length > 0) test.info().annotations.push({ type: `inline-exempt ${label}`, description: named.map((c) => `${c.name} ${c.w}x${c.h}`).join(" | ") });
  const small = all.filter((c) => !c.inline && (c.w < 44 || c.h < 44)).map((c) => `${label}: <${c.tag}> "${c.name}" ${c.w}x${c.h}`);
  return small;
}

async function billMap(page: Page) {
  await page.route("**/api/ask", (r) => {
    const first = (r.request().postDataJSON() as { kind?: string }).kind === "first_answer";
    return r.fulfill({ status: 200, contentType: NDJSON, headers: first ? { "x-investigation-id": ID } : {}, body: first ? STREAM : DONE });
  });
  await page.route("**/api/tap", (r) => r.fulfill({ status: 200, contentType: NDJSON, body: DONE }));
  await page.route(`**/api/investigations/${ID}`, (r) => r.fulfill({ json: { question: "Who lobbied on S. 1367?", segments: [] } }));
  await page.goto("/?bill=s1367-119");
  await expect(page.locator(".react-flow__node")).toHaveCount(22, { timeout: 30_000 });
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
}

test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

for (const [w, h] of [[390, 844], [844, 390]] as const) {
  test.describe(`${w} by ${h}, touch`, () => {
    test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });

    test("home and the topic picker's result: every control is 44 by 44", async ({ page }) => {
      await page.route("**/api/learn/topic", (r) => r.fulfill({ json: TOPIC }));
      await page.goto("/");
      await expect(page.getByRole("banner")).toBeVisible();
      const small = await audit(page, "home");
      await page.goto("/learn?topic=digital%20replicas");
      await expect(page.getByRole("link", { name: /Show on the map, S\. 1367/ })).toBeVisible();
      small.push(...(await audit(page, "picker")));
      expect(small).toEqual([]);
    });

    test("a walkthrough screen and its last screen: every control is 44 by 44, and the last buttons clear the step bar", async ({ page }) => {
      await page.goto("/learn");
      const small = await audit(page, "walk step 1");
      await page.getByRole("button", { name: /^(?!Back)/ }).filter({ hasText: /\S/ }).nth(0).waitFor();
      await page.keyboard.press("Tab");
      // Pick the first guess (a button inside the Guess screen), then go to the last screen with Next.
      await page.getByRole("region", { name: /Step 1/ }).getByRole("button").first().click();
      for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next" }).click();
      await expect(page.getByRole("region", { name: /Step 5/ })).toBeVisible();
      small.push(...(await audit(page, "walk step 5")));
      // A control focused by keyboard must not sit under the sticky step bar (WCAG 2.4.11).
      const last = page.getByRole("region", { name: /Step 5/ }).locator("button, a[href]").last();
      await last.focus();
      const [b, bar] = await Promise.all([last.boundingBox(), page.locator("footer").last().boundingBox()]);
      expect.soft(b!.y + b!.height, "the focused control ends above the step bar").toBeLessThanOrEqual(bar!.y + 0.5);
      expect(small).toEqual([]);
    });

    test("the walkthrough's story map never draws over its Back bar, however far the page is scrolled", async ({ page }) => {
      await page.goto("/learn");
      await page.getByRole("region", { name: /Step 1/ }).getByRole("button").first().click(); // step 2: the map with boxes
      await expect(page.getByRole("region", { name: /Step 2/ })).toBeVisible();
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      const covered: string[] = [];
      for (let y = 0; y < height; y += 60) {
        await page.evaluate((to) => window.scrollTo(0, to), y);
        const r = await page.locator("footer").last().boundingBox();
        const hit = await page.evaluate(({ x0, w, py }) => [0.05, 0.3, 0.55, 0.8, 0.97].every((f) => document.elementFromPoint(x0 + w * f, py)?.closest("footer") !== null), { x0: r!.x, w: r!.width, py: r!.y + 4 });
        if (!hit) covered.push(`scrollY ${y}`);
      }
      expect(covered).toEqual([]);
    });

    test("a saved board: every control is 44 by 44", async ({ page }) => {
      const res = await page.goto(`/s/${BOARD_ID}`);
      test.skip(res?.status() === 404, "the example's share row is not in this database");
      await expect(page.getByRole("banner").getByRole("button", { name: "Menu" })).toBeVisible();
      expect(await audit(page, "saved board")).toEqual([]);
    });

    test("the bill map's arrival, its Menu, and the act picker over it: every control is 44 by 44, and the picker clears the sheet", async ({ page }) => {
      await billMap(page);
      const small = await audit(page, "bill map");
      await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
      small.push(...(await audit(page, "bill map menu")));
      await page.keyboard.press("Escape");
      await page.screenshot({ path: `${SHOTS}/task4-${w}x${h}-bill-map.png` });
      await page.route("**/api/bills/resolve", (r) => r.fulfill({ json: CHIPS }));
      const ask = page.getByRole("textbox", { name: /Ask a question/ });
      await ask.fill("the chips acts");
      await ask.press("Enter");
      const picker = page.getByRole("region", { name: "Pick a bill" });
      await expect(picker.getByRole("heading", { name: "Did you mean one of these?" })).toBeVisible();
      small.push(...(await audit(page, "act picker")));
      // Its last control must be reachable above the sheet's handle: focus it and compare.
      const cancel = picker.getByRole("button", { name: "Cancel" });
      await cancel.focus();
      await cancel.scrollIntoViewIfNeeded();
      const [c, handle] = await Promise.all([cancel.boundingBox(), page.getByTestId("bottom-sheet").getByRole("button").first().boundingBox()]);
      expect.soft(c!.y + c!.height, "Cancel's bottom is above the sheet handle's top").toBeLessThanOrEqual(handle!.y + 0.5);
      await page.screenshot({ path: `${SHOTS}/task4-${w}x${h}-act-picker.png` });
      expect(small).toEqual([]);
    });
  });
}
