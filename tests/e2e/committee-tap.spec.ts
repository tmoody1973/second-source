// Task 8 end to end: the committee board's request path as a reader meets it. /api/ask answers with the server's own streams
// (tests/fixtures/streams/committee-{first,yes,no}-ssbk.ndjson: the runner on the recordings, kept equal by
// tests/unit/ask/committee-fixtures.test.ts). The PAC question's Yes goes back with the committee box and the map gains the PAC
// box; pressing the committee box or a member box never calls /api/tap (the model's branch). No model, no network, no database.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const QUESTION = "Which Senate Banking members appear in Anthropic's money records?";
const ID = "3f0c9a52-6d1e-4b8a-9c2f-5e7d1a0b4c63";
const stream = (name: string) => readFileSync(`tests/fixtures/streams/committee-${name}-ssbk.ndjson`, "utf8");

async function open(page: Page) {
  const asks: Record<string, unknown>[] = [];
  const taps: string[] = [];
  await page.route("**/api/ask", (r) => {
    const body = r.request().postDataJSON() as Record<string, unknown>;
    asks.push(body);
    const name = body.kind === "first_answer" ? "first" : body.pacAnswer === "yes" ? "yes" : body.pacAnswer === "no" ? "no" : "first";
    return r.fulfill({ status: 200, contentType: "application/x-ndjson; charset=utf-8", headers: { "x-investigation-id": ID }, body: stream(name) });
  });
  await page.route("**/api/tap", (r) => {
    taps.push(r.request().postData() ?? "");
    return r.fulfill({ status: 500, body: "{}" });
  });
  await page.goto("/");
  await page.getByRole("combobox", { name: "Viewing as" }).selectOption("reporter");
  await page.getByRole("textbox", { name: /Ask a question/ }).fill(QUESTION);
  await page.keyboard.press("Enter");
  return { asks, taps };
}
const node = (page: Page, id: string) => page.locator(`[data-node-id="${id}"]`);

test("Yes on the PAC question draws the PAC box; committee and member boxes never call /api/tap", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { asks, taps } = await open(page);
  const yes = page.getByRole("button", { name: "Yes" });
  await expect(yes).toBeVisible({ timeout: 15_000 });
  await expect(node(page, "committee:SSBK")).toBeVisible();
  await expect(node(page, "fec_committee:C00946111")).toHaveCount(0);

  await yes.click();
  await expect(node(page, "fec_committee:C00946111")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Yes" })).toHaveCount(0);
  expect(asks.at(-1)).toEqual({ kind: "panel", person: "reporter", investigationId: ID, nodeId: "committee:SSBK", pacAnswer: "yes" });

  await node(page, "committee:SSBK").click();
  await expect.poll(() => asks.length).toBe(3);
  expect(asks[2]).toMatchObject({ nodeId: "committee:SSBK", pacAnswer: "yes" });

  const member = page.locator('[data-node-id^="member:"]').first();
  await member.click();
  await expect.poll(() => asks.length).toBe(4);
  expect(String(asks[3]!.nodeId)).toMatch(/^member:/);
  expect(asks[3]!.pacAnswer).toBeUndefined();
  await expect(page.getByRole("button", { name: "Go deeper" })).toHaveCount(0);
  expect(taps).toEqual([]);
});
