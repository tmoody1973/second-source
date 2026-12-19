// Task 24b, rule 2: the bill the agent looked up is on the map even when the model leaves its box out. The server adds it from the
// bill's record, and its line goes solid only because checkLink finds the bill's number in the filing.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import type { SessionFn } from "@/lib/ask/session";
import { ModelPaused } from "@/lib/model/paused";
import { ReplyCutOff } from "@/lib/ask/session";
import { putRecords, type SourceRecord } from "@/lib/records/cache";
import { factRow } from "@/lib/panel/rows";
import type { RecordRef } from "@/lib/domain";
import type { LdaFiling } from "@/lib/sources/lda";
import { asRecord } from "../map/helpers";
import { events, post } from "./ask-helpers";

const RIAA = asRecord(JSON.parse(readFileSync("tests/fixtures/lda/filings/00378105-c9a7-4056-9518-092b71a301a1.json", "utf8")) as LdaFiling);
const BILL_RECORD: SourceRecord = {
  ref: "congress:119-s-1367", source: "congress", nativeId: "119-s-1367", url: "https://www.congress.gov/bill/119th-congress/senate-bill/1367",
  fetchedAt: "2026-12-14T00:00:00.000Z",
  payload: { congress: 119, type: "S", number: "1367", title: "NO FAKES Act of 2025", sponsors: [], cosponsors: [], committees: [], actions: [], latestAction: null },
};
const REPLY = [
  "root = Stack([map, panel])",
  "map = MapCanvas([n1, n2], [l1])",
  'n1 = MapNode("registrant:48827", "lobbying_firm", "OGR", null, "tentative")',
  'n2 = MapNode("client:155665", "organization", "RECORDING INDUSTRY ASSOCIATION OF AMERICA", null, "tentative")',
  `l1 = MapLink("registrant:48827", "client:155665", "hired", "${RIAA.ref}", "tentative", null, null, "2026-04-20")`,
  'panel = Panel("NO FAKES filers", [t])',
  't = TextBlock("A record-based sentence.")',
].join("\n");
const FIRST = { kind: "first_answer", person: "reporter", question: "Who started lobbying on the NO FAKES bills this year?" } as const;

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
  await putRecords(db, [RIAA, BILL_RECORD]);
}, 60_000);

const mapText = (es: Awaited<ReturnType<typeof events>>) => es.flatMap((e) => (e.type === "statements" && e.target === "map" ? [e.text] : [])).join("");

describe("POST /api/ask: the asked-about bill", () => {
  it("adds the bill the agent looked up, from its record, with a solid line from the filing that names it", async () => {
    const session: SessionFn = async function* (req) {
      req.onBill?.({ congress: 119, type: "s", number: 1367 });
      yield REPLY;
    };
    const map = mapText(await events(await post(db, session, FIRST)));
    expect(map).toContain('MapNode("bill:s1367-119", "bill", "S. 1367 NO FAKES Act of 2025"');
    expect(map).toMatch(/MapLink\("client:155665", "bill:s1367-119", "lobbied_on", "lda:00378105-c9a7-4056-9518-092b71a301a1", "ground_truth"/);
  });

  it("adds nothing when the agent looked up no bill", async () => {
    const session: SessionFn = async function* () {
      yield REPLY;
    };
    expect(mapText(await events(await post(db, session, FIRST)))).not.toContain("bill:");
  });
});

// Quality review 4: completing the map failed after the model had answered in full. The answer stood, was charged, and was then
// told "could not be completed" with the map finished a second time and the reply's checks skipped.
describe("POST /api/ask: completing the map fails after a full reply", () => {
  it("no error is shown, the map is finished once, and the reply is still checked; the turn is charged", async () => {
    const session: SessionFn = async function* (req) {
      req.onBill?.({ congress: 119, type: "s", number: 1368 }); // not cached: reading its record throws below
      yield REPLY;
    };
    const sources = {
      searchFilings: async () => ({ status: "none" as const, fetchedAt: "x" }), getFiling: async () => ({ status: "none" as const, fetchedAt: "x" }),
      getBill: async () => { throw new Error("database gone"); }, getReceipts: async () => ({ status: "none" as const, fetchedAt: "x" }),
    };
    const es = await events(await post(db, session, FIRST, { sources }));
    expect(es.some((e) => e.type === "error")).toBe(false);
    expect(es.filter((e) => e.type === "done")).toHaveLength(1);
    expect(mapText(es)).toContain('MapNode("client:155665"');
    expect(es.some((e) => e.type === "statements" && e.target === "panel" && /TextBlock\("A record-based sentence\."\)/.test(e.text))).toBe(true);
  });
});

describe("POST /api/ask: a bare bill number (the owner's S. 1367 bug)", () => {
  const ASKED = { kind: "first_answer", person: "reporter", question: "Who lobbied on S. 1367?" } as const;
  const WITH_OTHER_BILLS = [
    "root = Stack([map, panel])",
    "map = MapCanvas([n1, n2, b1, b2], [l1, l2, l3])",
    'n1 = MapNode("registrant:48827", "lobbying_firm", "OGR", null, "tentative")',
    'n2 = MapNode("client:155665", "organization", "RECORDING INDUSTRY ASSOCIATION OF AMERICA", null, "tentative")',
    'b1 = MapNode("bill:s1367-119", "bill", "S. 1367", null, "tentative")',
    'b2 = MapNode("bill:hr2794-119", "bill", "H.R. 2794", null, "tentative")',
    `l1 = MapLink("registrant:48827", "client:155665", "hired", "${RIAA.ref}", "tentative", null, null, "2026-04-20")`,
    `l2 = MapLink("client:155665", "bill:s1367-119", "lobbied_on", "${RIAA.ref}", "tentative", null, null, "2026-04-20")`,
    `l3 = MapLink("client:155665", "bill:hr2794-119", "lobbied_on", "${RIAA.ref}", "tentative", null, null, "2026-04-20")`,
    'panel = Panel("S. 1367", [t])',
    't = TextBlock("A record-based sentence.")',
  ].join("\n");

  it("says on screen which Congress it picked, and tells the agent the same before it runs", async () => {
    let scope: unknown = null;
    const session: SessionFn = async function* (req) {
      scope = req.billScope;
      yield REPLY;
    };
    const es = await events(await post(db, session, ASKED));
    expect(scope).toMatchObject({ congress: 119, ids: ["bill:s1367-119"], named: false });
    expect(es).toContainEqual({
      type: "bill_scope",
      text: "Showing S. 1367 from the current Congress (2025-2026). Bill numbers start over every two years.",
      other: { label: "Search S. 1367 from 2023-2024 instead", question: "Who lobbied on S. 1367 in the 118th Congress?" },
    });
  });

  it("draws the asked bill and leaves off the other bills the same filings name; the filings stay on their lines", async () => {
    const session: SessionFn = async function* () {
      yield WITH_OTHER_BILLS;
    };
    const es = await events(await post(db, session, ASKED));
    const map = mapText(es);
    expect(map).toContain('MapNode("bill:s1367-119"');
    expect(map).toMatch(/MapLink\("client:155665", "bill:s1367-119", "lobbied_on", "lda:00378105-c9a7-4056-9518-092b71a301a1", "ground_truth"/);
    expect(map).toMatch(/MapLink\("registrant:48827", "client:155665", "hired", "lda:00378105/);
    expect(map).not.toContain("bill:hr2794-119");
    expect(es.filter((e) => e.type === "link_dropped" || e.type === "statement_dropped")).toEqual([]);
  });

  it("keeps a companion the question names", async () => {
    const session: SessionFn = async function* () {
      yield WITH_OTHER_BILLS;
    };
    const map = mapText(await events(await post(db, session, { ...ASKED, question: "Who lobbied on S. 1367 and H.R. 2794?" })));
    expect(map).toContain('MapNode("bill:hr2794-119"');
  });

  it("puts the asked bill on the map even when the agent looked up another Congress's", async () => {
    const session: SessionFn = async function* (req) {
      req.onBill?.({ congress: 110, type: "s", number: 1367 });
      yield REPLY;
    };
    expect(mapText(await events(await post(db, session, ASKED)))).toContain('MapNode("bill:s1367-119", "bill", "S. 1367 NO FAKES Act of 2025"');
  });

  it("fetches the asked bill's record when no one has looked it up yet", async () => {
    const fresh = await createTestDb();
    await putRecords(fresh, [RIAA]);
    const asked: unknown[] = [];
    const sources = {
      searchFilings: async () => ({ status: "none" as const, fetchedAt: "x" }),
      getFiling: async () => ({ status: "none" as const, fetchedAt: "x" }),
      getReceipts: async () => ({ status: "none" as const, fetchedAt: "x" }),
      getBill: async (b: unknown) => (asked.push(b), { status: "ok" as const, fetchedAt: "x", rows: [{ ...(BILL_RECORD.payload as object), legislationUrl: BILL_RECORD.url } as never] }),
    };
    const session: SessionFn = async function* () {
      yield REPLY;
    };
    const map = mapText(await events(await post(fresh, session, ASKED, { sources })));
    expect(asked).toEqual([{ congress: 119, type: "s", number: 1367 }]);
    expect(map).toContain('MapNode("bill:s1367-119", "bill", "S. 1367 NO FAKES Act of 2025"');
  }, 60_000);

  // T30a: the first answer's panel opened without the bill card; only a tapped bill got it.
  const panelText = (es: Awaited<ReturnType<typeof events>>) => es.flatMap((e) => (e.type === "statements" && e.target === "panel" ? [e.text] : []));
  const loader = (seen: string[] = []) => async (nodeId: string) => (seen.push(nodeId), { bill: { status: "ok", bill: BILL_RECORD.payload, fetchedAt: "2026-12-17T00:00:00.000Z" }, lobbying: { status: "not_counted", reason: "late" } }) as never;

  it("a bill question's first answer opens its panel with the bill card, pinned first in the model's Panel", async () => {
    const seen: string[] = [];
    const session: SessionFn = async function* () {
      yield WITH_OTHER_BILLS;
    };
    const es = await events(await post(db, session, ASKED, { loadBill: loader(seen) }));
    const panel = panelText(es);
    expect(es.filter((e) => e.type === "statement_dropped")).toEqual([]);
    expect(seen).toEqual(["bill:s1367-119"]);
    expect(panel[0]?.startsWith('bill_card = BillTimeline({label: "S. 1367", congress: 119')).toBe(true);
    expect(panel).toContain('panel = Panel("S. 1367", [bill_card, t])\n');
  });

  it("a question with no bill gets no card, and a loader that fails leaves the panel as the model wrote it", async () => {
    const session: SessionFn = async function* () {
      yield REPLY;
    };
    expect(panelText(await events(await post(db, session, FIRST, { loadBill: loader() }))).join("")).not.toContain("BillTimeline");
    const failing = async () => {
      throw new Error("boom");
    };
    const panel = panelText(await events(await post(db, async function* () { yield WITH_OTHER_BILLS; }, ASKED, { loadBill: failing })));
    expect(panel.join("")).not.toContain("BillTimeline");
    expect(panel.join("")).toContain('panel = Panel("S. 1367", [t])');
  });

  it("a question with no bill number gets no bill_scope and keeps every bill box", async () => {
    const session: SessionFn = async function* () {
      yield WITH_OTHER_BILLS;
    };
    const es = await events(await post(db, session, FIRST));
    expect(es.some((e) => e.type === "bill_scope")).toBe(false);
    expect(mapText(es)).toContain("bill:hr2794-119");
  });
});


describe("POST /api/ask: counts in a first answer's prose (the owner's ruling)", () => {
  it("the model's \"114 filings ... the 40 newest\" never reaches the screen; the server's coverage line does", async () => {
    const session: SessionFn = async function* (req) {
      req.onActivity?.({ id: "c1", step: "search_lobbying", state: "done", source: "lda", count: 41 });
      req.onActivity?.({ id: "c1:hunts", step: "hunts", state: "done", count: 18, hunted: 40, of: 41 });
      yield REPLY.replace("A record-based sentence.", "The search found 114 filings that name the NO FAKES Act. The 40 newest were checked.");
    };
    const es = await events(await post(db, session, FIRST));
    const t = es.find((e) => e.type === "statements" && e.target === "panel" && e.text.startsWith("t = "));
    expect(t).toEqual({ type: "statements", target: "panel", text: 't = TextBlock("What the app read: 41 filings from the Senate LDA search; the lead hunts ran on 40 of them.")\n' });
  });
});

describe("POST /api/ask: the bill's facts before the model writes (streaming wave)", () => {
  const ASKED = { kind: "first_answer", person: "reporter", question: "Who lobbied on the NO FAKES Act (S. 1367)?" } as const;
  const ok = { status: "ok", bill: BILL_RECORD.payload, fetchedAt: "2026-12-17T00:00:00.000Z" } as never;

  it("the card and a panel to hold it go out first, written by the app; the model's panel follows; a count still running ends as late", async () => {
    let releaseModel!: () => void;
    const modelMayWrite = new Promise<void>((r) => (releaseModel = r));
    const session: SessionFn = async function* () {
      await modelMayWrite;
      yield REPLY;
    };
    const stages = () => ({ bill: Promise.resolve(ok), lobbying: new Promise<never>(() => {}) });
    const res = await post(db, session, ASKED, { billStages: stages });
    setTimeout(releaseModel, 50);
    const es = await events(res);
    const panel = es.flatMap((e) => (e.type === "statements" && e.target === "panel" ? [`${e.by ?? "model"}: ${e.text.slice(0, e.text.indexOf("(") + 1)}${/notCounted: "(\w+)"/.exec(e.text)?.[1] ?? ""}`] : []));
    expect(panel).toEqual(["app: bill_card = BillTimeline(counting", "app: panel = Panel(", "model: panel = Panel(", "model: t = TextBlock(", "app: bill_card = BillTimeline(late"]);
    const modelPanel = es.find((e) => e.type === "statements" && e.text.startsWith("panel = Panel(") && !e.by);
    expect(modelPanel).toMatchObject({ text: 'panel = Panel("NO FAKES filers", [bill_card, t])\n' });
    const firstModel = es.findIndex((e) => e.type === "statements" && !e.by);
    expect(es.findIndex((e) => e.type === "statements" && e.by === "app")).toBeLessThan(firstModel);
  });

  // Fix 6c (2026-12-17): the AI Gateway credit ran out. The free bill card still counts its filings, and the screen says live
  // answers are paused instead of the generic error. A stubbed refusal: no model is called.
  it("a gateway that refuses the model: the card still counts its filings, then one model_paused notice and no error", async () => {
    const session: SessionFn = async function* () {
      throw new ModelPaused();
    };
    let count!: (l: unknown) => void;
    const lobbying = new Promise((r) => (count = r));
    const stages = () => ({ bill: Promise.resolve(ok), lobbying: lobbying as never });
    const res = await post(db, session, ASKED, { billStages: stages });
    setTimeout(() => count({ status: "ok", rows: [], searched: ['"S. 1367"'] }), 50);
    const es = await events(res);
    expect(es.some((e) => e.type === "error")).toBe(false);
    expect(es.filter((e) => e.type === "model_paused")).toHaveLength(1);
    const cards = es.flatMap((e) => (e.type === "statements" && e.text.startsWith("bill_card = ") ? [e.text] : []));
    expect(cards.at(-1)).not.toMatch(/notCounted/); // the count arrived; never "late"
    expect(es.at(-1)?.type).toBe("done");
  });
});

// Ruling 2 (2026-12-18): the model's bill search ranks the clients; the model may draw only those, and the map's line says how
// many of the ranked set it drew and how many clients were not.
describe("POST /api/ask: the model draws from the ranked clients only", () => {
  const ASKED = { kind: "first_answer", person: "reporter", question: "Who lobbied on the NO FAKES Act (S. 1367)?" } as const;
  const ranked = (ids: string[]): SessionFn => async function* (req) {
    req.onActivity?.({ id: "s1", step: "search_lobbying", state: "done", source: "lda", count: 30, ranked: { ids, clients: 9 } });
    yield `${REPLY}\nn3 = MapNode("client:999", "organization", "NOT RANKED", null, "tentative")\n`;
  };

  it("keeps the ranked client, leaves an unranked one off, and says the ranked count on the map's line", async () => {
    const es = await events(await post(db, ranked(["client:155665"]), ASKED));
    const text = mapText(es);
    expect(text).toContain('"client:155665"');
    expect(text).not.toContain('"client:999"');
    expect(es.find((e) => e.type === "ranked")).toEqual({ type: "ranked", shown: 1, of: 1, others: 8, order: ["client:155665"] });
  });
});

// Rulings 2 to 4 (2026-12-18, decision 038): the server adds the ranked records the model left out, each its own box with the
// outside firm on its newest form and the lines that form backs; same-name records get only a dashed similar-name line.
describe("POST /api/ask: the server completes the ranked set", () => {
  const ASKED = { kind: "first_answer", person: "reporter", question: "Who lobbied on the NO FAKES Act (S. 1367)?" } as const;
  // Test record only (never shown in the app): the RIAA form again under a second client id with the same name but for "Inc".
  const TWIN_UUID = "00378105-c9a7-4056-9518-0000000000aa";
  const TWIN = asRecord({ ...(RIAA.payload as LdaFiling), filing_uuid: TWIN_UUID, client: { ...(RIAA.payload as LdaFiling).client, id: 155666, name: "Recording Industry Association of America" } } as LdaFiling);
  const firm = { id: 48827, name: "OGR" };
  const records = [
    { client: { id: 155665, name: "RECORDING INDUSTRY ASSOCIATION OF AMERICA INC" }, forms: 1, newest: "2026-04-20", ref: RIAA.ref, family: "recording industry association of america", firm },
    { client: { id: 155666, name: "Recording Industry Association of America" }, forms: 1, newest: "2026-04-20", ref: TWIN.ref, family: "recording industry association of america", firm },
  ];
  const session: SessionFn = async function* (req) {
    req.onActivity?.({ id: "s1", step: "search_lobbying", state: "done", source: "lda", count: 2, ranked: { ids: ["client:155665", "client:155666"], clients: 5, records: records.map((r, i) => ({ id: r.client.id, name: r.client.name, ref: r.ref, date: r.newest, firm: r.firm, family: r.family, rank: i + 1, familyForms: 2, familyRecords: 2, notDrawn: 0 })), bill: { label: "S. 1367", title: "NO FAKES Act of 2025" } } });
    yield ["root = Stack([map, panel])", "map = MapCanvas([n2], [])", 'n2 = MapNode("client:155665", "organization", "RIAA", null, "tentative")', 'panel = Panel("NO FAKES", [t])', 't = TextBlock("A record-based sentence.")'].join("\n");
  };

  it("adds the left-out record, the firm on each newest form with its solid hired line, the bill's lines, and a dashed similar-name line only", async () => {
    await putRecords(db, [TWIN]);
    const es = await events(await post(db, session, ASKED));
    const text = mapText(es);
    expect(text).toContain('MapNode("client:155666", "organization", "Recording Industry Association of America"');
    // Decision 039: each ranked box carries its rank and family counts in its own statement, the model's box and the server's.
    // Rules I8: the model's "RIAA" is drawn under the name its filing gives.
    expect(text).toMatch(/MapNode\("client:155665", "organization", "RECORDING INDUSTRY ASSOCIATION OF AMERICA INC", null, "tentative", null, 1, 2, 2, 0\)/);
    expect(text).toMatch(/MapNode\("client:155666", "organization", "Recording Industry Association of America", null, "tentative", null, 2, 2, 2, 0\)/);
    expect(text).toContain('MapNode("registrant:48827", "lobbying_firm", "OGR"');
    expect(text).toMatch(new RegExp(`MapLink\\("registrant:48827", "client:155666", "hired", "${TWIN.ref}", "ground_truth"`));
    expect(text).toMatch(new RegExp(`MapLink\\("registrant:48827", "client:155665", "hired", "${RIAA.ref}", "ground_truth"`));
    expect(text).toMatch(new RegExp(`MapLink\\("client:155666", "bill:s1367-119", "lobbied_on", "${TWIN.ref}", "ground_truth"`));
    // rule 3: the two records stay two boxes; what ties them is dashed, and no solid line joins them
    expect(text).toContain(`MapLink("client:155665", "client:155666", "same_as", "${TWIN.ref}", "tentative")`);
    expect(text).not.toMatch(/MapLink\("client:15566[56]", "client:15566[56]", "[a-z_]+", "[^"]*", "(ground_truth|corroborated)"/);
    expect(es.find((e) => e.type === "ranked")).toEqual({ type: "ranked", shown: 2, of: 2, others: 3, order: ["client:155665", "client:155666"], bill: { label: "S. 1367", title: "NO FAKES Act of 2025" } });
  });
});

// Job C (2026-12-17): when the model cannot answer, the map stayed "Map · 0 nodes" though the server held the filings. It now draws
// a plain map from the records alone, through the same check as the model's statements: solid lines only for filed records.
describe("POST /api/ask: a map from the records when the model cannot answer", () => {
  const ASKED = { kind: "first_answer", person: "reporter", question: "Who lobbied on the NO FAKES Act (S. 1367)?" } as const;
  const ok = { status: "ok", bill: BILL_RECORD.payload, fetchedAt: "2026-12-17T00:00:00.000Z" } as never;
  const counted = { status: "ok", rows: [factRow(RIAA.payload as LdaFiling, RIAA.ref as RecordRef)], searched: ['"S. 1367"'] };
  const stages = () => ({ bill: Promise.resolve(ok), lobbying: Promise.resolve(counted) as never });

  it("AI Gateway refused: the ranked client and the bill are drawn from its newest form, solid, with its filed amount, tagged as the app's", async () => {
    const session: SessionFn = async function* () {
      throw new ModelPaused();
    };
    const es = await events(await post(db, session, ASKED, { billStages: stages }));
    const map = es.filter((e) => e.type === "statements" && e.target === "map");
    expect(map.length).toBeGreaterThan(0);
    expect(map.every((e) => e.type === "statements" && e.by === "app")).toBe(true);
    const text = mapText(es);
    // Ruling 4 (2026-12-18): the outside firm on the client's newest form naming the bill is drawn, its line solid from that form.
    expect(text).toContain('MapNode("registrant:48827", "lobbying_firm", "OGR"');
    expect(text).toMatch(/MapLink\("registrant:48827", "client:155665", "hired", "lda:00378105-c9a7-4056-9518-092b71a301a1", "ground_truth"/);
    expect(text).toContain('MapNode("client:155665", "organization", "RECORDING INDUSTRY ASSOCIATION OF AMERICA INC"'); // the name as filed
    expect(text).toMatch(/MapLink\("client:155665", "bill:s1367-119", "lobbied_on", "lda:00378105-c9a7-4056-9518-092b71a301a1", "ground_truth", null, null, "[0-9-]+", [0-9.]+,/); // the amount is the filing's
    expect(es.find((e) => e.type === "records_map")).toEqual({ type: "records_map", drawn: 3, notDrawn: 0 });
    expect(es.find((e) => e.type === "ranked")).toEqual({ type: "ranked", shown: 1, of: 1, others: 0, order: ["client:155665"], bill: { label: "S. 1367", title: "NO FAKES Act of 2025" } });
    expect(es.filter((e) => e.type === "model_paused")).toHaveLength(1);
    expect(es.findIndex((e) => e.type === "records_map")).toBeLessThan(es.findIndex((e) => e.type === "model_paused"));
  });

  it("a model error draws the same map, and still says the answer could not be completed", async () => {
    const session: SessionFn = async function* () {
      throw new Error("gateway 500");
    };
    const es = await events(await post(db, session, ASKED, { billStages: stages }));
    expect(mapText(es)).toContain('"client:155665"');
    expect(es.some((e) => e.type === "records_map")).toBe(true);
    expect(es.some((e) => e.type === "error")).toBe(true);
  });

  // The owner's demo question, live 2026-12-18: the reply was cut off (its stream ended before the turn settled) while the search
  // waited on lda.gov, and the map stayed empty though the card's read held 271 forms. A cut-off now draws from the records too.
  it("a reply cut off before any box: the same map from the card's records, then the cut-off notice", async () => {
    const session: SessionFn = async function* () {
      throw new ReplyCutOff("no_done");
    };
    const es = await events(await post(db, session, ASKED, { billStages: stages }));
    expect(mapText(es)).toMatch(/MapLink\("client:155665", "bill:s1367-119", "lobbied_on", "lda:00378105-c9a7-4056-9518-092b71a301a1", "ground_truth"/);
    expect(es.find((e) => e.type === "records_map")).toEqual({ type: "records_map", drawn: 3, notDrawn: 0 });
    expect(es.find((e) => e.type === "activity" && e.step === "records_map")).toMatchObject({ detail: "The model's reply was cut off" });
    expect(es.findIndex((e) => e.type === "records_map")).toBeLessThan(es.findIndex((e) => e.type === "reply_cut_off"));
    expect(es.at(-1)?.type).toBe("done");
  });

  it("a reply that ends with no box: the same map from the card's records", async () => {
    const session: SessionFn = async function* () {
      yield ['root = Stack([panel])', 'panel = Panel("NO FAKES", [t])', 't = TextBlock("lda.gov was busy.")'].join("\n");
    };
    const es = await events(await post(db, session, ASKED, { billStages: stages }));
    expect(mapText(es)).toContain('"client:155665"');
    expect(es.find((e) => e.type === "records_map")).toEqual({ type: "records_map", drawn: 3, notDrawn: 0 });
  });

  it("a reply cut off after the search ranked its records: the ranked records are drawn at once, without waiting for the count", async () => {
    const session: SessionFn = async function* (req) {
      req.onActivity?.({ id: "s1", step: "search_lobbying", state: "done", source: "lda", count: 1, ranked: { ids: ["client:155665"], clients: 4, records: [{ id: 155665, name: "RECORDING INDUSTRY ASSOCIATION OF AMERICA INC", ref: RIAA.ref, date: "2026-04-20", firm: { id: 48827, name: "OGR" }, family: "recording industry association of america", rank: 1, familyForms: 1, familyRecords: 1, notDrawn: 0 }], bill: { label: "S. 1367", title: "NO FAKES Act of 2025" } } });
      throw new ReplyCutOff("no_done");
    };
    const never = () => ({ bill: Promise.resolve(ok), lobbying: new Promise(() => {}) as never, uncapped: new Promise(() => {}) as never });
    const es = await events(await post(db, session, ASKED, { billStages: never, recordsWaitMs: 60_000 }));
    expect(mapText(es)).toMatch(/MapLink\("client:155665", "bill:s1367-119", "lobbied_on", "lda:00378105-c9a7-4056-9518-092b71a301a1", "ground_truth"/);
    expect(es.find((e) => e.type === "records_map")).toEqual({ type: "records_map", drawn: 3, notDrawn: 3 });
    expect(es.some((e) => e.type === "reply_cut_off")).toBe(true);
  });

  it("a map the model already drew is completed, not redrawn: no records_map tag", async () => {
    const session: SessionFn = async function* () {
      const lines = REPLY.split("\n");
      yield `${lines.filter((l) => l.startsWith("n1 ") || l.startsWith("n2 ")).join("\n")}\n`;
      await new Promise((r) => setTimeout(r, 20));
      throw new ModelPaused();
    };
    const es = await events(await post(db, session, ASKED, { billStages: stages }));
    expect(es.some((e) => e.type === "records_map")).toBe(false);
    expect(mapText(es)).not.toContain("rec_n");
  });

  it("no filings counted: nothing is drawn and no tag is sent (rule 5)", async () => {
    const none = () => ({ bill: Promise.resolve(ok), lobbying: Promise.resolve({ status: "ok", rows: [], searched: ['"S. 1367"'] }) as never });
    const es = await events(await post(db, async function* () { throw new ModelPaused(); }, ASKED, { billStages: none }));
    expect(mapText(es)).toBe("");
    expect(es.some((e) => e.type === "records_map")).toBe(false);
  });
});

// Job D (2026-12-17): for H.R. 4346 the count was not done when the first answer's 60 s count wait ended, so the records map never
// came. When the model cannot answer, the server now waits for the count itself (up to the route's limit), saying what it waits
// for, and then draws the map.
describe("POST /api/ask: the model could not answer and the count runs past the card's own wait", () => {
  const ASKED = { kind: "first_answer", person: "reporter", question: "Who lobbied on the NO FAKES Act (S. 1367)?" } as const;
  const ok = { status: "ok", bill: BILL_RECORD.payload, fetchedAt: "2026-12-17T00:00:00.000Z" } as never;
  const counted = { status: "ok", rows: [factRow(RIAA.payload as LdaFiling, RIAA.ref as RecordRef)], searched: ['"S. 1367"'] };
  const LATE = { status: "not_counted", reason: "late" };
  const refused: SessionFn = async function* (req) {
    req.onActivity?.({ id: "model:1", step: "model", state: "running" });
    throw new ModelPaused();
  };

  it("waits for the count, says so while it waits, then draws the map from it before the paused notice", async () => {
    let land!: (l: unknown) => void;
    const uncapped = new Promise((r) => (land = r));
    // The card's own wait runs out after the model was refused, as on the real H.R. 4346 run (refused at once, 60 s wait).
    const stages = () => ({ bill: Promise.resolve(ok), lobbying: new Promise((r) => setTimeout(() => r(LATE), 30)) as never, uncapped: uncapped as never });
    const res = await post(db, refused, ASKED, { billStages: stages });
    setTimeout(() => land(counted), 80);
    const es = await events(res);
    const at = (p: (e: (typeof es)[number]) => boolean) => es.findIndex(p);
    const waiting = at((e) => e.type === "activity" && e.step === "records_map" && e.state === "running");
    expect(waiting).toBeGreaterThan(-1);
    expect(es[waiting]).toMatchObject({ detail: "Live answers are paused" });
    expect(at((e) => e.type === "activity" && e.id === "model:1" && e.state === "failed")).toBeLessThan(waiting); // no "Reading the question" while it waits
    expect(es.some((e) => e.type === "statements" && /notCounted: "late"/.test(e.text))).toBe(false);
    expect(mapText(es)).toMatch(/MapLink\("client:155665", "bill:s1367-119", "lobbied_on", "lda:00378105-c9a7-4056-9518-092b71a301a1", "ground_truth"/);
    expect(at((e) => e.type === "activity" && e.step === "records_map" && e.state === "done")).toBeGreaterThan(waiting);
    expect(at((e) => e.type === "records_map")).toBeLessThan(at((e) => e.type === "model_paused"));
    expect(es.at(-1)?.type).toBe("done");
  });

  it("the route's time runs out first: no map, the card says still being counted, and the paused notice still comes", async () => {
    const stages = () => ({ bill: Promise.resolve(ok), lobbying: Promise.resolve(LATE) as never, uncapped: new Promise(() => {}) as never });
    const es = await events(await post(db, refused, ASKED, { billStages: stages, recordsWaitMs: 100 }));
    expect(mapText(es)).toBe("");
    expect(es.some((e) => e.type === "records_map")).toBe(false);
    expect(es.filter((e) => e.type === "statements" && e.text.startsWith("bill_card = ")).at(-1)).toMatchObject({ text: expect.stringContaining('notCounted: "late"') });
    expect(es.find((e) => e.type === "activity" && e.step === "records_map" && e.state !== "running")).toMatchObject({ state: "could_not_check" });
    expect(es.filter((e) => e.type === "model_paused")).toHaveLength(1);
  });

  // Fix round 1 (rule 5): an "ok" count that lda.gov was too busy to answer, with nothing read, said "no records found".
  it("lda.gov busy and nothing read: could not check, never no records found", async () => {
    const busy = { status: "ok", rows: [], searched: ['"S. 1367"'], busy: { unanswered: 1 } };
    const stages = () => ({ bill: Promise.resolve(ok), lobbying: Promise.resolve(busy) as never, uncapped: Promise.resolve(busy) as never });
    const es = await events(await post(db, refused, ASKED, { billStages: stages }));
    const rows = es.flatMap((e) => (e.type === "activity" && e.step === "records_map" ? [e] : []));
    expect(rows.map((r) => r.state)).not.toContain("none");
    expect(rows.at(-1)).toMatchObject({ state: "could_not_check", cause: "server_error" });
    expect(mapText(es)).toBe("");
  });

  it("a model that already drew boxes is not held for the count", async () => {
    let waited = false;
    const stages = () => ({ bill: Promise.resolve(ok), lobbying: Promise.resolve(LATE) as never, uncapped: new Promise(() => ((waited = true), undefined)) as never });
    const drew: SessionFn = async function* () {
      yield `${REPLY.split("\n").filter((l) => l.startsWith("n1 ") || l.startsWith("n2 ")).join("\n")}\n`;
      await new Promise((r) => setTimeout(r, 20));
      throw new ModelPaused();
    };
    const es = await events(await post(db, drew, ASKED, { billStages: stages, recordsWaitMs: 60_000 }));
    expect(es.some((e) => e.type === "activity" && e.step === "records_map")).toBe(false);
    expect(es.at(-1)?.type).toBe("done");
    expect(waited).toBe(true); // the promise exists; it simply is not awaited
  });
});

