// The demo minute (design spec, "Build order (decision 008)") on live records, measured (Task 20).
// DEMO_LIVE=1 runs it against the real app, built (`npx eve build && npm run build && npx next start`, never `next dev`, so no
// route compile time lands in the numbers), with real keys and Neon dev: paid model calls, about $0.80 a pass at Task 20's
// measured gateway prices (two first answers about $0.25 each, a tap panel a few cents).
// Without DEMO_LIVE, /api/ask and /api/tap come from the recorded streams (as in workspace.spec.ts), to debug selectors for free.
// Two kinds of assertion (Task 20 rulings, ruling 1): app behaviour is asserted hard; what depends on the live records
// (S. 4591 on the map, a check dropping a lead, a lead holding, a near match) is asserted when present and otherwise recorded
// as an annotation, "not present on live records: <what>" ("not present in the recorded streams" on a fixture run). Nothing here
// changes the question, a prompt or the data to make one appear. The test never answers a person's step: checks are app-wide,
// so a test click would plant a judgement no person made, for every investigation. Only checks the code runs may settle a lead.
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";

const LIVE = process.env.DEMO_LIVE === "1";
const QUESTION = "Who started lobbying on the NO FAKES bills this year?";
const CALL_SHEET_QUESTION = "Make a call sheet of who to ask for comment about lobbying on the NO FAKES bills.";
// LDA links are built on lda.gov (PRINT_URL, lib/hunts/common.ts; lda.senate.gov no longer resolves); fec.gov and congress.gov are the other filing hosts
const FILING_URL = /^https:\/\/([a-z0-9-]+\.)*(lda\.gov|fec\.gov|congress\.gov)\//;
const TAPPABLE = ["lobbying_firm", "organization", "lobbyist", "bill"]; // the node kinds a tap opens (client, registrant, lobbyist, bill ids)
const MEASURED_TAPS = 5; // ruling 4
const MAX_CHECK_RUNS = 12; // each /api/tools call spends a guest reply
const WAIT = LIVE ? 240_000 : 15_000;
test.use({ actionTimeout: 30_000 }); // a stuck action fails in 30 s, not at the test timeout

type Ev = { type: string; target?: string; reason?: string; component?: string; source?: string; timings?: unknown; components?: string[]; at: number };
type Req = { path: string; body: { kind?: string; nodeId?: string; person?: string }; start: number; end: number | null; events: Ev[]; unreadLines: number };
type Box = { at: number; n: number };

/** Wraps fetch in the page: each /api/ask and /api/tap stream is teed and logged (event types, reasons, component names; no record text). */
function recorder() {
  const w = window as unknown as { __demo: { requests: Req[]; boxes: Box[] } };
  w.__demo = { requests: [], boxes: [] };
  const orig = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = new URL(url, location.href).pathname;
    if (path !== "/api/ask" && path !== "/api/tap") return orig(input, init);
    const req: Req = { path, body: init?.body ? JSON.parse(String(init.body)) : {}, start: performance.now(), end: null, events: [], unreadLines: 0 };
    w.__demo.requests.push(req);
    const res = await orig(input, init);
    if (!res.body) return res;
    const [mine, theirs] = res.body.tee();
    void (async () => {
      const reader = mine.getReader();
      const dec = new TextDecoder();
      let carry = "";
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const lines = (carry + dec.decode(value, { stream: true })).split("\n");
          carry = lines.pop() ?? "";
          for (const l of lines.filter((x) => x.trim() !== "")) {
            let e: Record<string, unknown>;
            try {
              e = JSON.parse(l) as Record<string, unknown>;
            } catch {
              req.unreadLines += 1; // counted, so a bad line cannot silently shorten the event counts
              continue;
            }
            const text = typeof e.text === "string" ? e.text : "";
            const components = [...text.matchAll(/^\s*\w+\s*=\s*([A-Z]\w*)\(/gm)].map((m) => m[1] as string);
            const rest = Object.fromEntries(Object.entries(e).filter(([k]) => k !== "text" && k !== "message")); // no record text kept
            req.events.push({ ...(rest as Omit<Ev, "at">), ...(components.length ? { components } : {}), at: performance.now() });
          }
        }
      } catch {
        // an aborted request: the app drops it too
      } finally {
        req.end = performance.now();
      }
    })();
    return new Response(theirs, { status: res.status, statusText: res.statusText, headers: res.headers });
  };
  const count = () => document.querySelectorAll('section[aria-label="Map"] button[data-kind]').length;
  let last = 0;
  new MutationObserver(() => {
    const n = count();
    if (n !== last) w.__demo.boxes.push({ at: performance.now(), n });
    last = n;
  }).observe(document, { childList: true, subtree: true });
}

const ndjson = (name: string) => readFileSync(`tests/fixtures/streams/${name}.ndjson`, "utf8");
async function serveFixtures(page: Page) {
  const reply = (file: string) => ({ status: 200, contentType: "application/x-ndjson; charset=utf-8", headers: { "x-investigation-id": "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11" }, body: ndjson(file) });
  await page.route("**/api/ask", (r) => r.fulfill(reply((r.request().postDataJSON() as { kind: string }).kind === "first_answer" ? "first-answer" : "panel-invariant")));
  await page.route("**/api/tap", (r) => r.fulfill(reply("tap-invariant")));
  // the recorded investigation is not in the database: checks and near-match answers never reach it from a fixture run
  await page.route("**/api/tools/**", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "fixture run" }) }));
}

const mapSection = (page: Page) => page.locator('section[aria-label="Map"]');
const aside = (page: Page) => page.getByRole("complementary", { name: "Side panel" });
const boxes = (page: Page) => mapSection(page).locator("button[data-kind]");
const boxLabel = (b: Locator) => b.locator("span").first().innerText();
const log = (page: Page) => page.evaluate(() => (window as unknown as { __demo: { requests: Req[]; boxes: Box[] } }).__demo);
const note = (what: string) => test.info().annotations.push({ type: LIVE ? "not present on live records" : "not present in the recorded streams", description: what });

async function idle(page: Page) {
  await expect(mapSection(page)).toHaveAttribute("aria-busy", "false", { timeout: WAIT });
  await expect(aside(page)).toHaveAttribute("aria-busy", "false", { timeout: WAIT });
}

async function ask(page: Page, question: string) {
  await page.getByRole("textbox", { name: /Ask a question/ }).fill(question);
  await page.keyboard.press("Enter");
  await expect(boxes(page).first()).toBeVisible({ timeout: WAIT });
  await idle(page);
}

const doneOf = (r: Req | undefined) => r?.events.find((e) => e.type === "done");
const firstAt = (r: Req | undefined, target: string) => r?.events.find((e) => e.type === "statements" && e.target === target)?.at ?? null;
const rel = (t: number | null | undefined, from: number) => (t == null ? null : Math.round(t - from));

/** One tap's numbers: client marks (stream and DOM) and the server's done timings, for the map branch and its panel. */
async function measureTap(page: Page, nodeId: string, label: string, before: number) {
  const d = await log(page);
  const tap = [...d.requests].reverse().find((r) => r.path === "/api/tap" && r.body.nodeId === nodeId);
  const panel = [...d.requests].reverse().find((r) => r.path === "/api/ask" && r.body.kind === "panel" && r.body.nodeId === nodeId);
  if (!tap) throw new Error(`no /api/tap request was made for ${label}`);
  const box = d.boxes.find((b) => b.at >= tap.start && b.n > before);
  const tapDone = doneOf(tap)?.at ?? tap.end;
  const panelDone = doneOf(panel)?.at ?? panel?.end ?? null;
  return {
    label,
    nodeKind: nodeId.split(":")[0],
    newBoxes: (d.boxes.at(-1)?.n ?? before) - before,
    client: {
      firstNewBoxOnScreenMs: rel(box?.at, tap.start),
      firstMapStatementsMs: rel(firstAt(tap, "map"), tap.start),
      branchDoneMs: rel(tapDone, tap.start),
      panelFirstStatementsMs: panel ? rel(firstAt(panel, "panel"), panel.start) : null,
      panelDoneMs: panel ? rel(panelDone, panel.start) : null,
      panelAfterBranchMs: panelDone != null && tapDone != null ? Math.round(panelDone - tapDone) : null,
    },
    server: { tap: doneOf(tap)?.timings ?? null, panel: doneOf(panel)?.timings ?? null },
    panelComponents: [...new Set(panel?.events.flatMap((e) => (e.target === "panel" ? e.components ?? [] : [])) ?? [])].sort(),
  };
}
type TapResult = Awaited<ReturnType<typeof measureTap>>;

async function tapBox(page: Page, box: Locator): Promise<TapResult> {
  const label = await boxLabel(box);
  const before = await boxes(page).count();
  const sent = page.waitForRequest((r) => r.url().endsWith("/api/tap"));
  await box.focus(); // a box can sit a pan away from the fitted view, where no click lands; Tab and Enter reach every box
  await page.keyboard.press("Enter");
  const nodeId = ((await sent).postDataJSON() as { nodeId: string }).nodeId;
  await idle(page);
  await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible({ timeout: WAIT });
  return measureTap(page, nodeId, label, before);
}

/** Map boxes, by first-span label, whose kind a tap opens and that are not yet tapped. */
async function nextTappable(page: Page, tapped: Set<string>, kind?: string, label?: RegExp): Promise<Locator | null> {
  const all = boxes(page);
  for (let i = 0; i < (await all.count()); i++) {
    const b = all.nth(i);
    const k = (await b.getAttribute("data-kind")) ?? "";
    const l = await boxLabel(b);
    if ((kind ? k === kind : TAPPABLE.includes(k)) && !tapped.has(l) && (!label || label.test(await b.innerText()))) return b;
  }
  return null;
}

type Findings = {
  leadCardsSeen: number;
  arrived: Record<string, string>; // lead id -> the status its first card arrived with
  dropped: Record<string, string>; // lead id -> which check dropped it, and who ran it
  held: Record<string, string>;
  personSteps: Record<string, string>; // "lead id/check id" -> needs a person, not answered by the test
  checkRunsByTest: string[]; // "lead id/check id -> result status"
  nearMatches: { a: string; b: string; onMap: number }[];
  checkRuns: number;
};

/** Rule 6 on every lead card in the panel: its first section heading is "Rule these out first", above its checks. */
async function assertLeadOpenings(page: Page, f: Findings) {
  const cards = aside(page).locator("article[data-status]");
  for (let i = 0; i < (await cards.count()); i++) {
    const card = cards.nth(i);
    await expect(card.locator("h4").first()).toHaveText("Rule these out first");
    const order = await card.evaluate((el) => {
      const h = [...el.querySelectorAll("h4")].find((x) => x.textContent === "Rule these out first");
      const list = el.querySelector("ul");
      return h && list ? h.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING : 0;
    });
    expect(order, "the checks come after 'Rule these out first'").toBeTruthy();
    f.leadCardsSeen += 1;
    const id = (await card.getAttribute("data-lead-id")) ?? `card ${f.leadCardsSeen}`;
    f.arrived[id] ??= (await card.getAttribute("data-status")) ?? "";
  }
}

async function assertDropped(page: Page, card: Locator, nodesBefore: number) {
  await expect(card).toHaveAttribute("data-status", "dropped");
  await expect(card.getByTestId("dropped-by")).toBeVisible();
  await expect(card.getByText(/^Dropped: .+/)).toBeVisible(); // the verdict names the check that dropped it
  await expect(card).toBeVisible(); // a dropped lead stays on screen (rule 6)
  expect(await boxes(page).count()).toBe(nodesBefore); // and nothing leaves the map
}

/** Runs each lead's code-run checks (bounded) and records what settled. Person steps are listed, never answered (I4 ruling). */
async function workLeads(page: Page, f: Findings) {
  // The panel's leads are in their own tab (Task 23): open it, so a card and its Run check buttons are on screen.
  const leadsTab = aside(page).getByRole("tab", { name: /^(Leads|Worth a closer look) \(\d+\)$/ });
  if ((await leadsTab.count()) > 0) await leadsTab.click();
  const cards = aside(page).locator("article[data-status]");
  const nodesBefore = await boxes(page).count();
  for (let i = 0; i < (await cards.count()); i++) {
    const card = cards.nth(i);
    const id = (await card.getAttribute("data-lead-id")) ?? `card ${i + 1}`;
    const droppedBy = async () => (await card.locator("li", { hasText: "Checked: rules it out" }).first().getAttribute("data-check-id")) ?? "?";
    if ((await card.getAttribute("data-status")) === "dropped") {
      await assertDropped(page, card, nodesBefore);
      f.dropped[id] ??= `arrived dropped, by check ${await droppedBy()} (run by the server)`;
    }
    while ((await card.getAttribute("data-status")) === "open" && f.checkRuns < MAX_CHECK_RUNS) {
      const run = card.getByRole("button", { name: "Run check" }).first();
      if ((await run.count()) === 0) break;
      const row = card.locator("li").filter({ has: page.getByRole("button", { name: "Run check" }) }).first();
      const check = (await row.getAttribute("data-check-id")) ?? "?";
      await run.click();
      f.checkRuns += 1;
      await expect(row.getByRole("button", { name: "Run check" })).toHaveCount(0, { timeout: 60_000 });
      const status = (await card.getAttribute("data-status")) ?? "";
      f.checkRunsByTest.push(`${id}/${check} -> lead ${status}`);
      if (status === "dropped") {
        await assertDropped(page, card, nodesBefore);
        f.dropped[id] ??= `dropped by check ${check} (run by the test)`;
      }
    }
    const status = await card.getAttribute("data-status");
    if (status === "holds") {
      await expect(card.getByText("Holds: no check ruled it out")).toBeVisible();
      f.held[id] ??= f.arrived[id] === "holds" ? "arrived holding" : "holds after code-run checks";
    }
    if (status === "open") {
      const rows = card.locator("li").filter({ has: page.getByRole("button", { name: "Does not rule it out" }) });
      for (const check of await rows.evaluateAll((ls) => ls.map((l) => l.getAttribute("data-check-id") ?? "?"))) {
        f.personSteps[`${id}/${check}`] = "needs a person, not answered by the test";
      }
    }
  }
}

/** R14: a near-match card names two records by node id; they are two different ids, and each one on the map is its own box. */
async function checkNearMatches(page: Page, f: Findings) {
  const cards = aside(page).locator('section[aria-label="Possible same record"]');
  const onMap = await boxes(page).evaluateAll((bs) => bs.map((x) => x.getAttribute("data-node-id") ?? ""));
  for (let i = 0; i < (await cards.count()); i++) {
    const [a, b] = await cards.nth(i).locator("[data-node-id]").evaluateAll((ps) => ps.map((p) => p.getAttribute("data-node-id") ?? ""));
    expect(a, "a near match names two records").toBeTruthy();
    expect(b, "a near match names two records").toBeTruthy();
    expect(a, "a near match is never one record").not.toBe(b);
    const drawn = [a, b].filter((x) => onMap.includes(x as string));
    for (const x of drawn) expect(onMap.filter((y) => y === x).length, `${x} is one box of its own`).toBe(1);
    if (!f.nearMatches.some((m) => m.a === a && m.b === b)) f.nearMatches.push({ a: a as string, b: b as string, onMap: drawn.length });
  }
}

async function inspectPanel(page: Page, f: Findings) {
  await assertLeadOpenings(page, f);
  await workLeads(page, f);
  await checkNearMatches(page, f);
}

test("the demo minute on live records, measured", async ({ page }) => {
  test.setTimeout(LIVE ? 1_200_000 : 120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(recorder);
  if (!LIVE) await serveFixtures(page);
  const f: Findings = { leadCardsSeen: 0, arrived: {}, dropped: {}, held: {}, personSteps: {}, checkRunsByTest: [], nearMatches: [], checkRuns: 0 };
  const taps: TapResult[] = [];
  const tapped = new Set<string>();
  const tap = async (b: Locator) => {
    const r = await tapBox(page, b);
    tapped.add(r.label);
    taps.push(r);
    await inspectPanel(page, f);
    return r;
  };

  let firstNodes = 0;
  let demoNodes = 0;
  let broadcastTap: TapResult | undefined;
  const callSheetLog = { rows: 0, links: 0 };
  // Written however the run ends, so a failed or cut-short live pass still leaves its numbers.
  const save = async () => {
    const d = await log(page).catch(() => ({ requests: [] as Req[], boxes: [] as Box[] }));
    const invalid: Record<string, number> = {};
    let repairs = 0;
    for (const e of d.requests.flatMap((r) => r.events)) {
      if (e.type === "statement_dropped" || e.type === "link_dropped") invalid[`${e.type}:${e.reason}`] = (invalid[`${e.type}:${e.reason}`] ?? 0) + 1;
      if (e.type === "repaired") repairs += 1;
    }
    const first = d.requests.find((r) => r.path === "/api/ask" && r.body.kind === "first_answer");
    const results = {
      live: LIVE,
      firstAnswer: { firstMapStatementsMs: rel(firstAt(first, "map"), first?.start ?? 0), doneMs: rel(doneOf(first)?.at ?? first?.end, first?.start ?? 0), server: doneOf(first)?.timings ?? null, nodes: firstNodes, nodesAfterTaps: demoNodes },
      taps,
      broadcastTap,
      findings: f,
      callSheet: callSheetLog,
      invalid,
      repairs,
      requests: d.requests.map((r) => ({ path: r.path, kind: r.body.kind ?? "tap", person: r.body.person, events: r.events.length, unreadLines: r.unreadLines, errors: r.events.filter((e) => ["error", "limit", "reply_cut_off", "could_not_check", "no_records"].includes(e.type)).map((e) => `${e.type}${e.reason ? `:${e.reason}` : ""}${e.source ? `:${e.source}` : ""}`) })),
    };
    const out = process.env.DEMO_RESULTS ?? test.info().outputPath("demo-results.json");
    writeFileSync(out, JSON.stringify(results, null, 2));
    await test.info().attach("demo-results", { path: out, contentType: "application/json" });
  };

  try {
    await page.goto("/");
    await test.step("0:00 one sentence in; 0:05 the map grows", async () => {
      await ask(page, QUESTION);
      firstNodes = await boxes(page).count();
      expect(firstNodes).toBeGreaterThan(0);
      await inspectPanel(page, f);
    });

    let firm: TapResult | undefined;
    await test.step("0:15 tap a firm, then a bill: different panels (R7)", async () => {
      const firmBox = await nextTappable(page, tapped, "lobbying_firm");
      expect(firmBox, "a lobbying firm is on the demo map").not.toBeNull();
      firm = await tap(firmBox as Locator);
      let bill = await nextTappable(page, tapped, "bill", /S\.?\s*4591/);
      if (!bill) {
        note("S. 4591 as a tappable box");
        bill = await nextTappable(page, tapped, "bill");
      }
      if (!bill) return note("any bill box on the demo map (R7 firm-versus-bill panel check not run)");
      const billTap = await tap(bill);
      expect(firm.panelComponents.length, "the firm's panel was recorded with its components").toBeGreaterThan(0);
      expect(billTap.panelComponents.length, "the bill's panel was recorded with its components").toBeGreaterThan(0);
      expect(billTap.panelComponents.join(","), "a bill's panel is composed from other components than a firm's").not.toBe(firm.panelComponents.join(","));
    });

    await test.step("measure five taps on the demo map (ruling 4)", async () => {
      while (taps.length < MEASURED_TAPS) {
        const b = await nextTappable(page, tapped);
        if (!b) break;
        await tap(b);
      }
      if (taps.length < MEASURED_TAPS) note(`${MEASURED_TAPS} tappable boxes (only ${taps.length} taps measured)`);
    });

    await test.step("0:25 to 0:40 leads, checks and near matches, as the records have them", () => {
      if (f.leadCardsSeen === 0) note("a lead in any panel of the demo map");
      if (Object.keys(f.dropped).length === 0) note("a code-settled check dropping a lead");
      if (Object.keys(f.held).length === 0) note("a lead that holds");
      if (f.nearMatches.length === 0) note("a near-match card");
      else if (!f.nearMatches.some((m) => m.onMap === 2)) note("a near match with both records drawn on the map");
    });

    demoNodes = await boxes(page).count();
    await test.step("0:48 the call sheet: every row links its filing", async () => {
      await ask(page, CALL_SHEET_QUESTION);
      const sheet = aside(page).getByRole("table", { name: /Call sheet/ });
      if (!LIVE && (await sheet.count()) === 0) return note("a call sheet (the recorded streams have none)");
      await expect(sheet).toBeVisible();
      const rows = sheet.locator("tbody tr");
      expect(await rows.count()).toBeGreaterThan(0);
      for (let i = 0; i < (await rows.count()); i++) {
        const links = rows.nth(i).locator("a[href]");
        expect(await links.count(), `call-sheet row ${i + 1} has a source link`).toBeGreaterThan(0);
        for (const href of await links.evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""))) expect(href).toMatch(FILING_URL);
        callSheetLog.rows += 1;
        callSheetLog.links += await links.count();
      }
    });

    await test.step("0:55 switch to Broadcast: same map, panel re-composed large", async () => {
      const b = await nextTappable(page, new Set());
      expect(b, "a tappable box on the call-sheet map").not.toBeNull();
      broadcastTap = await tapBox(page, b as Locator); // the switch re-composes the panel of the selected box
      const before = await boxes(page).count();
      await page.getByLabel("Viewing as").selectOption("broadcast");
      await idle(page);
      expect(await boxes(page).count()).toBe(before);
      await expect(aside(page).locator('[data-size="large"]').first()).toBeVisible({ timeout: WAIT });
      await expect(aside(page).getByText(/This panel was built for/)).toHaveCount(0);
    });

  } finally {
    await save();
  }
});
