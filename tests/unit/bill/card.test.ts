// The bill card's props, written by the server from the bill's Congress.gov record and the panel's rows. Real records:
// S. 1367 (a CRS summary, 13 cosponsors) and S. 2455 (no summary yet, 3 cosponsors); real NO FAKES filings for the bars.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billCard, crsExcerpt } from "@/lib/bill/card";
import type { RecordRef } from "@/lib/domain";
import { billTimelineProps } from "@/lib/openui/bill-schema";
import type { FactRow } from "@/lib/panel/facts";
import { getBill, type CongressBill } from "@/lib/sources/congress";

const SEARCHED = ['"S. 1367"', '"S.1367"', '"S 1367"', '"NO FAKES Act"'];

const route = (rec: Record<string, unknown>) => async (u: URL | RequestInfo) => {
  const p = new URL(String(u)).pathname;
  const part = p.endsWith("/actions") ? rec.actions : p.endsWith("/cosponsors") ? rec.cosponsors : p.endsWith("/committees") ? rec.committees : p.endsWith("/summaries") ? rec.summaries : p.endsWith("/titles") ? { titles: [], pagination: { count: 0 } } : rec.bill;
  return new Response(JSON.stringify(part));
};
async function bill(n: string, type: string, num: number): Promise<CongressBill> {
  const r = await getBill({ congress: 119, type, number: num }, { fetchImpl: route(JSON.parse(readFileSync(`tests/fixtures/congress/${n}.json`, "utf8"))) as typeof fetch });
  if (r.status !== "ok") throw new Error("expected ok");
  return r.rows[0] as CongressBill;
}
const row = (ref: string, period: string | null, key: number | null): FactRow => ({
  ref: ref as RecordRef, date: "2026-07-20", year: 2026, period, periodKey: key, typeCode: "Q2", typeWords: "Report", noActivity: false, replaces: 0,
  firm: { id: 1, name: "F" }, client: { id: 2, name: "C" }, amountUsd: null, amountKind: null, onBehalfOf: false, lobbyists: [],
});
const ROWS = [row("lda:a", "Q2 2026", 20262), row("lda:b", "Q2 2026", 20262), row("lda:c", "Q3 2026", 20263), row("lda:d", "Q1 2025", 20251), row("lda:e", null, null)];
const TODAY = "2026-12-17";

beforeEach(() => vi.stubEnv("CONGRESS_API_KEY", "test-key-not-real"));
afterEach(() => vi.unstubAllEnvs());

describe("billCard for a resolution (review I2)", () => {
  it("builds the card of S.Res. 1 with a simple resolution's steps and its own Congress.gov page", async () => {
    const r = JSON.parse(readFileSync("tests/fixtures/congress/sres1-119.json", "utf8"));
    const x = r.bill.bill;
    const b: CongressBill = {
      congress: 119, type: "SRES", number: "1", title: x.title, introducedDate: x.introducedDate, originChamber: "Senate", legislationUrl: x.legislationUrl,
      sponsors: [], cosponsors: [], committees: [], actions: r.actions.actions, latestAction: x.latestAction, summaries: [], laws: [],
    };
    const c = billCard({ nodeId: "bill:sres1-119", result: { status: "ok", bill: b, fetchedAt: "2026-12-17T00:00:00.000Z" }, lobbying: { status: "ok", rows: [], searched: [] }, today: TODAY });
    expect(c.bill.label).toBe("S.Res. 1");
    expect(c.bill.url).toContain("/senate-resolution/1");
  });
});

describe("crsExcerpt", () => {
  it("skips the title line, decodes entities and keeps whole sentences, an abbreviation never ending one", () => {
    const html = "<p><strong>Short Title Act</strong></p><p>This bill creates a right (e.g., for a voice) of the U.S. person.&nbsp;It sets penalties. It also does a third thing.</p>";
    expect(crsExcerpt(html)).toEqual({ text: "This bill creates a right (e.g., for a voice) of the U.S. person. It sets penalties.", cut: true });
  });

  it("one sentence when two would run long; a single overlong sentence is cut at a word, and says so", () => {
    const long = `<p>${"word ".repeat(120)}end.</p>`;
    const r = crsExcerpt(long);
    expect(r?.cut).toBe(true);
    expect(r?.text.endsWith("…")).toBe(true);
    expect(r?.text.length).toBeLessThanOrEqual(321);
    expect(crsExcerpt("<p></p>")).toBeNull();
  });
});

describe("billCard", () => {
  it("S. 1367: number, title, the CRS summary's first sentences with its version, the sponsor and cosponsors", async () => {
    const p = billCard({ nodeId: "bill:s1367-119", result: { status: "ok", bill: await bill("s1367-119", "s", 1367), fetchedAt: "2026-12-17T10:00:00.000Z" }, lobbying: { status: "ok", rows: ROWS, searched: SEARCHED }, today: TODAY });
    expect(billTimelineProps.safeParse(p).success).toBe(true);
    expect(p.bill).toEqual({ label: "S. 1367", congress: 119, title: "NO FAKES Act of 2025", url: "https://www.congress.gov/bill/119th-congress/senate-bill/1367", sourceRef: "congress:119-s-1367", fetchedAt: "2026-12-17T10:00:00.000Z" });
    expect(p.summary).toEqual({
      text: "This bill creates a federal intellectual property right to protect individuals from unauthorized digital replicas (e.g., digital content made using generative artificial intelligence) of their voice and visual likeness.",
      version: "Introduced in Senate",
      date: "2025-04-09",
      cut: true,
    });
    expect(p.sponsor).toEqual({ name: "Sen. Christopher A. Coons", party: "D", state: "DE", bioguideId: "C001088" });
    expect(p.cosponsors).toHaveLength(13);
    expect(p.cosponsors?.[0]).toMatchObject({ name: "Sen. Marsha Blackburn", party: "R", state: "TN", date: "2025-04-09", original: true, bioguideId: "B001243" });
    expect(p.track?.steps.find((s) => s.state === "here")?.key).toBe("committee");
  });

  it("counts every filing it is given by the quarter each covers, oldest first; never a cut list", async () => {
    const p = billCard({ nodeId: "bill:s1367-119", result: { status: "ok", bill: await bill("s1367-119", "s", 1367), fetchedAt: "x" }, lobbying: { status: "ok", rows: ROWS, searched: SEARCHED }, today: TODAY });
    expect(p.lobbying).toEqual({ quarters: [{ label: "Q1 2025", count: 1 }, { label: "Q2 2026", count: 2 }, { label: "Q3 2026", count: 1 }], noQuarter: 1, counted: 5, searched: SEARCHED });
  });

  it("a set that could not be read whole: no quarters, only why", async () => {
    const p = billCard({ nodeId: "bill:s1367-119", result: { status: "ok", bill: await bill("s1367-119", "s", 1367), fetchedAt: "x" }, lobbying: { status: "not_counted", reason: "rate_limited", retryAfterSec: 40 }, today: TODAY });
    expect(p.lobbying).toEqual({ notCounted: "rate_limited", retryAfterSec: 40 });
    expect(billTimelineProps.safeParse(p).success).toBe(true);
  });

  it("S. 2455: Congress has published no summary yet", async () => {
    const p = billCard({ nodeId: "bill:s2455-119", result: { status: "ok", bill: await bill("s2455-119", "s", 2455), fetchedAt: "x" }, lobbying: { status: "ok", rows: ROWS, searched: SEARCHED }, today: TODAY });
    expect(p.summary).toBeUndefined();
    expect(p.noSummary).toBe("none_yet");
    expect(p.bill.title).toBe("TRAIN Act");
    expect(p.sponsor).toMatchObject({ name: "Sen. Peter Welch", party: "D", state: "VT" });
    expect(p.cosponsors?.map((c) => c.name)).toEqual(["Sen. Marsha Blackburn", "Sen. Josh Hawley", "Sen. Adam B. Schiff"]);
  });

  it("a record read before summaries were kept: the summary was not read, never 'none yet'", async () => {
    const b = await bill("s2455-119", "s", 2455);
    const { summaries: _, ...old } = b;
    void _;
    expect(billCard({ nodeId: "bill:s2455-119", result: { status: "ok", bill: old, fetchedAt: "x" }, lobbying: { status: "ok", rows: [], searched: SEARCHED }, today: TODAY }).noSummary).toBe("not_read");
  });

  it("marks a withdrawn cosponsor and keeps them in the list", async () => {
    const b = await bill("s2455-119", "s", 2455);
    const withdrawn = { ...b, cosponsors: b.cosponsors.map((c, i) => (i === 1 ? { ...c, sponsorshipWithdrawnDate: "2025-09-02" } : c)) };
    const p = billCard({ nodeId: "bill:s2455-119", result: { status: "ok", bill: withdrawn, fetchedAt: "x" }, lobbying: { status: "ok", rows: [], searched: SEARCHED }, today: TODAY });
    expect(p.cosponsors?.[1]).toMatchObject({ name: "Sen. Josh Hawley", withdrawn: "2025-09-02" });
  });

  it("Congress.gov did not answer: the number, Congress and link only, and the status says so; the bars still count", () => {
    const p = billCard({ nodeId: "bill:hr2794-119", result: { status: "could_not_check" }, lobbying: { status: "ok", rows: ROWS, searched: SEARCHED }, today: TODAY });
    expect(billTimelineProps.safeParse(p).success).toBe(true);
    expect(p).toMatchObject({ status: "could_not_check", bill: { label: "H.R. 2794", congress: 119, url: "https://www.congress.gov/bill/119th-congress/house-bill/2794" } });
    expect(p.track).toBeUndefined();
    expect(p.sponsor).toBeUndefined();
    expect(p.lobbying).toMatchObject({ counted: 5 });
  });

  it("no filing names the bill: a count of zero, which the card says as no records found", async () => {
    const p = billCard({ nodeId: "bill:s1367-119", result: { status: "none" }, lobbying: { status: "ok", rows: [], searched: SEARCHED }, today: TODAY });
    expect(p.status).toBe("none");
    expect(p.lobbying).toEqual({ quarters: [], noQuarter: 0, counted: 0, searched: SEARCHED });
  });
});
