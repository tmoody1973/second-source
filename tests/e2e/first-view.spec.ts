// Decision 040, first view: a ranked bill map keeps the bill box and the top of the ranking in view while the server's completion
// streams in after the model's boxes, and when the answer is done. The stream is the live S. 1367 run of 2026-12-18
// (tests/fixtures/streams/bill-s1367.ndjson), replayed in the page at the run's shape: the model's 11 boxes, the panel, then the
// server's second batch. Before 77ba8e2 each box of the second batch reframed the view onto itself, at the bottom of the ranking.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const LINES = readFileSync("tests/fixtures/streams/bill-s1367.ndjson", "utf8").split("\n").filter(Boolean);
const INV = "61895de7-2676-4bbd-8e06-877e8419b2d0";
const TOP = /^RECORDING INDUSTRY ASSOCIATION OF AMERICA INC/; // ranked first (the stream's ranked.order[0], client:155665)

/** Replays /api/ask from the recorded lines, pausing where the live run paused: after the model's boxes and before the second batch. */
async function replay(page: Page, lines: readonly string[], gapMs: number) {
  const firstPanel = lines.findIndex((l, i) => i > 15 && l.includes('"target":"panel"'));
  const secondBatch = lines.findIndex((l, i) => i > firstPanel && l.includes('"target":"map"'));
  await page.addInitScript(({ lines, firstPanel, secondBatch, gapMs, inv }) => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      if (!String(input).endsWith("/api/ask")) return real(input, init);
      const enc = new TextEncoder();
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const body = new ReadableStream<Uint8Array>({
        async start(c) {
          for (const [i, l] of lines.entries()) {
            if (i === firstPanel || i === secondBatch) await sleep(gapMs);
            c.enqueue(enc.encode(`${l}\n`));
            await sleep(i >= secondBatch ? 120 : 40); // the second batch arrives box by box, as the live run's did
          }
          c.close();
        },
      });
      return new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson; charset=utf-8", "x-investigation-id": inv } });
    };
  }, { lines: [...lines], firstPanel, secondBatch, gapMs, inv: INV });
}

test("a ranked bill map keeps the bill and the top of the ranking in view while the second batch arrives and when done", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 }); // the live run's size
  await replay(page, LINES, 1500);
  await page.goto("/");
  await page.getByRole("textbox", { name: /Ask a question/ }).fill("Who lobbied on the NO FAKES Act (S. 1367)?");
  await page.keyboard.press("Enter");
  const bill = page.locator('button[data-kind="bill"]');
  const top = page.getByRole("button", { name: TOP });
  await expect(top).toBeVisible({ timeout: 10_000 });
  await expect(bill).toBeInViewport({ ratio: 0.99 }); // the model's batch, framed
  await expect(top).toBeInViewport({ ratio: 0.99 });
  // While the second batch streams in: sampled until it ends.
  const boxes = page.locator("button[data-kind]");
  await expect.poll(() => boxes.count(), { timeout: 10_000 }).toBeGreaterThan(11);
  for (let i = 0; i < 8; i++) {
    await expect(bill).toBeInViewport({ ratio: 0.99 });
    await expect(top).toBeInViewport({ ratio: 0.99 });
    await page.waitForTimeout(250);
  }
  await expect(page.getByText(/^Map · 22 nodes/)).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1000); // the re-rank's glide (MapCanvas SETTLE_MS)
  await expect(bill).toBeInViewport({ ratio: 0.99 });
  await expect(top).toBeInViewport({ ratio: 0.99 });
});
