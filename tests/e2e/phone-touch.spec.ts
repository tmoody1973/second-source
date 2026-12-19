// Phone plan Task 4: touch targets and safe-area clearance. On every screen a phone meets, each visible button, link, input, select,
// summary and [role=button] is at least 44 by 44 CSS px, at 390 by 844 and 844 by 390 (Chromium with isMobile and hasTouch; no
// WebKit here). The one exception is a link set inside a running sentence, which the page lists as `inline` and the test prints
// (an annotation), so the exceptions are named, never silent. Safe-area insets are zero in Chromium: the source scan in
// tests/unit/app/safe-area.test.ts covers the declarations. No network, no model; the saved-board test skips without its DB row.
import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { EXAMPLES } from "@/lib/examples";

// On CI a missing share row is a failure (the database is wrong), not a reason to skip; locally it skips.
const CI = Boolean(process.env.CI);
function needRow(res: { status(): number } | null | undefined) {
  if (res?.status() !== 404) return;
  if (CI) throw new Error("the saved example's share row is missing from the database CI runs against");
  test.skip(true, "the example's share row is not in this database");
}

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
      // A link may extend its hit area with an invisible ::after (the In-house tag): count the larger of the two, as a finger does.
      const after = getComputedStyle(el, "::after");
      const ext = after.content !== "none" && after.position === "absolute" ? { w: parseFloat(after.width) || 0, h: parseFloat(after.height) || 0 } : { w: 0, h: 0 };
      out.push({ tag: el.tagName.toLowerCase(), name: (el.getAttribute("aria-label") ?? (own || el.getAttribute("placeholder") || el.id)).slice(0, 60), w: Math.round(Math.max(r.width, ext.w)), h: Math.round(Math.max(r.height, ext.h)), inline });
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

    test("every walkthrough screen, 1 to 5: every control is 44 by 44", async ({ page }) => {
      await page.goto("/learn");
      const small = await audit(page, "walk step 1");
      await page.getByRole("region", { name: /Step 1/ }).getByRole("button").first().click(); // a guess goes on to step 2
      for (let step = 2; step <= 5; step++) {
        await expect(page.getByRole("region", { name: new RegExp(`Step ${step}`) })).toBeVisible();
        small.push(...(await audit(page, `walk step ${step}`)));
        if (step < 5) await page.getByRole("button", { name: "Next" }).click();
      }
      expect(small).toEqual([]);
    });

    test("walkthrough steps 2 to 5: Tab reaches every control clear of the step bar, whatever was scrolled behind it", async ({ page }) => {
      await page.goto("/learn");
      await page.getByRole("region", { name: /Step 1/ }).getByRole("button").first().click();
      for (let step = 2; step <= 5; step++) {
        await expect(page.getByRole("region", { name: new RegExp(`Step ${step}`) })).toBeVisible();
        expect(await tabThrough(page, null), `step ${step}`).toEqual([]);
        if (step < 5) await page.getByRole("button", { name: "Next" }).click();
      }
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

    test("Walk me through this over the map: its dialog's controls are 44 by 44, and Tab clears its step bar", async ({ page }) => {
      await billMap(page);
      await page.getByRole("button", { name: "Walk me through this" }).click();
      const dialog = page.getByRole("dialog", { name: "Walk me through this" });
      await expect(dialog).toBeVisible();
      const small = await audit(page, "dialog step 1");
      await dialog.getByRole("region", { name: /Step 1/ }).getByRole("button").first().click();
      for (let step = 2; step <= 5; step++) {
        await expect(dialog.getByRole("region", { name: new RegExp(`Step ${step}`) })).toBeVisible();
        small.push(...(await audit(page, `dialog step ${step}`)));
        expect(await tabThrough(page, "[role=dialog]"), `dialog step ${step}`).toEqual([]);
        if (step < 5) await dialog.getByRole("button", { name: "Next" }).click();
      }
      expect(small).toEqual([]);
    });

    test("a saved board: every control is 44 by 44", async ({ page }) => {
      const res = await page.goto(`/s/${BOARD_ID}`);
      needRow(res);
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

    test("the In-house tag keeps its small look; a 44 px hit area reaches down into the gap and clears the box's text and selection", async ({ page }) => {
      await billMap(page);
      const link = page.locator('a[aria-label^="In-house filing"]').first();
      const node = page.locator(".react-flow__node").filter({ has: link }).first();
      await centreOnMap(page, node);
      const [L, N] = await Promise.all([link.boundingBox(), node.boundingBox()]);
      expect(L!.height, "the visible tag is back to its old height").toBeLessThan(24);
      expect(N!.width).toBeGreaterThan(150); // a drawn box at map zoom 1
      await page.screenshot({ path: `${SHOTS}/task4r1-${w}x${h}-inhouse-box.png`, clip: { x: Math.max(0, N!.x - 12), y: Math.max(0, N!.y - 12), width: Math.min(N!.width + 24, w - Math.max(0, N!.x - 12)), height: N!.height + 70 } });

      // (c) no line of the box's text is under the tag.
      const lines = await node.evaluate((el) => {
        const rects: { x: number; y: number; r: number; b: number; what: string }[] = [];
        for (const t of el.querySelectorAll<HTMLElement>("button span:not([data-tag-room])")) {
          if (t.querySelector("span") || t.closest("[data-tag-room]") || !t.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(t);
          for (const q of range.getClientRects()) rects.push({ x: q.left, y: q.top, r: q.right, b: q.bottom, what: t.textContent!.trim().slice(0, 30) });
        }
        return rects;
      });
      const hits = lines.filter((q) => q.x < L!.x + L!.width && q.r > L!.x && q.y < L!.y + L!.height && q.b > L!.y).map((q) => q.what);
      expect(hits, "text under the tag").toEqual([]);

      // (d) the hit area: 44 px tall at the tag's centre, down into the gap, and it is the link there.
      const cx = L!.x + L!.width / 2;
      const down = await page.evaluate(({ x, y }) => { const el = document.elementFromPoint(x, y); return el?.closest("a")?.getAttribute("aria-label") ?? null; }, { x: cx, y: L!.y + L!.height + 20 });
      expect(down).toMatch(/^In-house filing/);
      const past = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("a") ?? null, { x: cx, y: L!.y + 48 });
      expect(past, "the hit area stops under 48 px").toBeNull();

      // (b) a tap on the extension below the box's edge opens the filing, and does not select the box.
      const pressed = node.getByRole("button").first();
      const [popup] = await Promise.all([page.waitForEvent("popup"), page.touchscreen.tap(cx, L!.y + L!.height + 12)]);
      await popup.close();
      await expect(pressed).toHaveAttribute("aria-pressed", "false");

      // (a) a tap at the box's lower right, just outside the tag, selects the box.
      await page.touchscreen.tap(N!.x + N!.width - 3, L!.y + L!.height / 2);
      await expect(pressed).toHaveAttribute("aria-pressed", "true");
    });
  });
}

/** Tab through the page's controls in order. Before each Tab the next one is scrolled to sit behind the sticky step bar; after it
 *  the control must be the thing under its own centre and end at or above the bar's top. Returns what failed. */
async function tabThrough(page: Page, scroller: string | null): Promise<string[]> {
  const bad: string[] = [];
  const count = await page.evaluate((sel) => {
    const root = sel ? document.querySelector(sel)! : document;
    return [...root.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, summary, [tabindex='0']")].filter((e) => !e.closest("footer") && !e.closest("[inert]") && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden").length;
  }, scroller);
  for (let i = 0; i < count; i++) {
    const r = await page.evaluate(({ sel, i }) => {
      const root = sel ? document.querySelector<HTMLElement>(sel)! : document.documentElement;
      const all = [...(sel ? root : document).querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, summary, [tabindex='0']")].filter((e) => !e.closest("footer") && !e.closest("[inert]") && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden");
      const next = all[i]!;
      const bar = (sel ? root : document).querySelector<HTMLElement>("footer:last-of-type") ?? document.querySelector<HTMLElement>("footer")!;
      const barTop = bar.getBoundingClientRect().top;
      const scrollEl = sel ? root : (document.scrollingElement as HTMLElement);
      scrollEl.scrollTop += next.getBoundingClientRect().top - (barTop + 2); // the next target starts just behind the bar
      (all[i - 1] ?? document.body).focus({ preventScroll: true });
      return { name: (next.getAttribute("aria-label") ?? next.textContent ?? next.tagName).trim().slice(0, 40) };
    }, { sel: scroller, i });
    await page.keyboard.press("Tab");
    const after = await page.evaluate((sel) => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const q = el.getBoundingClientRect();
      const bar = (sel ? document.querySelector(sel)! : document).querySelector("footer")!.getBoundingClientRect();
      const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      return { onTop: hit !== null && el.contains(hit), clear: q.bottom <= bar.top + 0.5, bottom: Math.round(q.bottom), barTop: Math.round(bar.top) };
    }, scroller);
    if (after === null) bad.push(`${r.name}: focus went nowhere`);
    else if (!after.onTop || !after.clear) bad.push(`${r.name}: ${after.onTop ? "" : "covered, "}${after.clear ? "" : `bottom ${after.bottom} under bar top ${after.barTop}`}`);
  }
  return bad;
}

/** Slide the map's viewport (the DOM transform, no pointer) so `node` sits in the middle of the canvas. */
async function centreOnMap(page: Page, node: Locator) {
  await page.evaluate((box) => {
    const vp = document.querySelector<HTMLElement>(".react-flow__viewport")!;
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)/.exec(vp.style.transform)!;
    const canvas = document.querySelector(".react-flow")!.getBoundingClientRect();
    const dx = canvas.left + canvas.width / 2 - (box.x + box.width / 2);
    const dy = canvas.top + canvas.height / 2 - 12 - (box.y + box.height / 2);
    vp.style.transform = `translate(${Number(m[1]) + dx}px, ${Number(m[2]) + dy}px) scale(${m[3]})`;
  }, (await node.boundingBox())!);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}
