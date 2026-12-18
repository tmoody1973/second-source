// The bill card's record: fetched from Congress.gov and cached under the same key as the agent's get_bill, so a bill read once
// is read from the cache next time; a record cached before summaries were kept is read again; a source that fails or hangs is
// "could not check", never an empty card.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { billLoader } from "@/lib/bill/load";
import { createTestDb, type Db } from "@/lib/db/client";
import type { ToolSources } from "@/lib/agent/tools";
import { putRecords } from "@/lib/records/cache";
import { syncRuns } from "@/lib/db/schema";
import type { CongressBill } from "@/lib/sources/congress";
import type { LdaFiling } from "@/lib/sources/lda";

/** A filing for quarter q of year y: the bill's own number and its record's title in the activity, as billMatches needs. */
const filing = (i: number, y: number, q: 1 | 2 | 3 | 4, bill = 1367): LdaFiling => ({
  filing_uuid: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, filing_type: `Q${q}`, filing_year: y,
  filing_period: ["first_quarter", "second_quarter", "third_quarter", "fourth_quarter"][q - 1] as string,
  dt_posted: `${y}-0${q * 3}-20T10:00:00-04:00`, registrant: { id: 1, name: "A FIRM" }, client: { id: 100 + i, name: `CLIENT ${i}` },
  lobbying_activities: [{ general_issue_code: "CPT", description: `S. ${bill}, TRAIN Act` }],
  filing_document_url: `https://lda.gov/filings/public/filing/${i}/print/`,
});
const ok = (rows: readonly LdaFiling[]) => async () => ({ status: "ok" as const, rows, fetchedAt: "2026-12-17T10:00:00.000Z" });
/** The record of bill n, introduced at the Congress's start so every quarter's filing can be about it. */
const bill = (n: string, introducedDate = "2025-01-03") => async () => ({ status: "ok" as const, rows: [{ ...TRAIN, number: n, introducedDate }], fetchedAt: "2026-12-17T10:00:00.000Z" });

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
}, 240_000);

const fx = JSON.parse(readFileSync("tests/fixtures/congress/s2455-119.json", "utf8")) as { bill: { bill: Record<string, unknown> } };
const TRAIN: CongressBill = {
  congress: 119, type: "S", number: "2455", title: "TRAIN Act", introducedDate: "2025-07-24", originChamber: "Senate",
  legislationUrl: String(fx.bill.bill.legislationUrl), sponsors: [], cosponsors: [], committees: [], actions: [], latestAction: null, summaries: [], laws: [], titles: ["TRAIN Act"],
};
const sources = (getBill: ToolSources["getBill"], searchFilings: ToolSources["searchFilings"] = async () => ({ status: "none", fetchedAt: "x" })): ToolSources => ({
  searchFilings, getFiling: async () => ({ status: "none", fetchedAt: "x" }), getBill, getReceipts: async () => ({ status: "none", fetchedAt: "x" }),
});

describe("billLoader", () => {
  it("fetches an uncached bill, caches it, and reads it from the cache the next time", async () => {
    let calls = 0;
    const load = billLoader({ db, sources: sources(async () => (calls++, { status: "ok", rows: [TRAIN], fetchedAt: "2026-12-17T10:00:00.000Z" })) });
    const r = await load("bill:s2455-119");
    expect(r?.bill).toMatchObject({ status: "ok", bill: { title: "TRAIN Act" }, fetchedAt: "2026-12-17T10:00:00.000Z" });
    expect((await load("bill:s2455-119"))?.bill).toMatchObject({ status: "ok", bill: { title: "TRAIN Act" } });
    expect(calls).toBe(1);
  });

  it("a bill cached before summaries were kept is read again", async () => {
    const old = { ...TRAIN, number: "3000" };
    delete (old as { summaries?: unknown }).summaries;
    await putRecords(db, [{ ref: "congress:119-s-3000" as never, source: "congress", nativeId: "119-s-3000", url: TRAIN.legislationUrl as string, fetchedAt: "2026-12-16T00:00:00.000Z", payload: old }]);
    await db.insert(syncRuns).values({ source: "congress", query: "bill/119/s/3000", rows: 1, status: "ok", refs: { refs: ["congress:119-s-3000"], fetchedAt: "2026-12-16T00:00:00.000Z" } });
    let calls = 0;
    const load = billLoader({ db, sources: sources(async () => (calls++, { status: "ok", rows: [{ ...TRAIN, number: "3000" }], fetchedAt: "2026-12-17T11:00:00.000Z" })) });
    expect((await load("bill:s3000-119"))?.bill).toMatchObject({ status: "ok", bill: { summaries: [] }, fetchedAt: "2026-12-17T11:00:00.000Z" });
    expect(calls).toBe(1);
  });

  it("Congress.gov has no such bill: none", async () => {
    expect((await billLoader({ db, sources: sources(async () => ({ status: "none", fetchedAt: "x" })) })("bill:hr9999-119"))?.bill).toEqual({ status: "none" });
  });

  it("a source that fails, throws or hangs is could not check", async () => {
    const failed = billLoader({ db, sources: sources(async () => ({ status: "could_not_check", source: "congress", reason: "rate_limited" })) });
    expect((await failed("bill:s1-119"))?.bill).toEqual({ status: "could_not_check" });
    const threw = billLoader({ db, sources: sources(async () => { throw new Error("socket hang up"); }) });
    expect((await threw("bill:s2-119"))?.bill).toEqual({ status: "could_not_check" });
    const hung = billLoader({ db, sources: sources(() => new Promise(() => undefined)) }, { timeoutMs: 30 });
    expect((await hung("bill:s3-119"))?.bill).toEqual({ status: "could_not_check" });
  });

  it("not a bill node: not asked", async () => {
    let calls = 0;
    const load = billLoader({ db, sources: sources(async () => (calls++, { status: "none", fetchedAt: "x" })) });
    expect(await load("registrant:1")).toBeNull();
    expect(calls).toBe(0);
  });

  // The S. 1367 bars (2026-12-17): drawn from the panel's 40 newest of 280 filings they showed 1 form, then 39, a spike that
  // does not exist. The bars now count every filing on record that names the bill in its Congress, or none at all.
  it("counts every filing that names the bill in its Congress, past the 40 a panel is sent", async () => {
    const all = Array.from({ length: 45 }, (_, i) => filing(i + 1, i < 20 ? 2025 : 2026, (((i % 4) + 1) as 1 | 2 | 3 | 4)));
    const r = await billLoader({ db, sources: sources(bill("1367"), async (q) => (q.filing_year === 2025 ? ok(all.filter((f) => f.filing_year === 2025)) : ok(all.filter((f) => f.filing_year === 2026)))()) })("bill:s1367-119");
    expect(r?.lobbying.status).toBe("ok");
    if (r?.lobbying.status !== "ok") return;
    expect(r.lobbying.rows).toHaveLength(45);
    expect(r.lobbying.searched).toEqual(['"S. 1367"', '"S.1367"', '"S 1367"', '"TRAIN Act"']); // the record's short title is searched too
  });

  // Fix 4d (2026-12-18): a list read to the bill's ceiling of results is its newest part: counted, and the card says so.
  it("a list read to the ceiling: counted from the newest results read, marked as the ceiling", async () => {
    const cut: ToolSources["searchFilings"] = async (q) =>
      q.filing_specific_lobbying_issues === undefined ? { status: "none", fetchedAt: "x" } : { status: "ok", rows: [filing(1, 2026, 3, 1366)], fetchedAt: "x", truncated: { fetched: 1, reason: "page_cap", read: 825, of: 9_000 } };
    const r = await billLoader({ db, sources: sources(bill("1366"), cut) })("bill:s1366-119");
    expect(r?.lobbying).toMatchObject({ status: "ok", busy: { ceiling: true } });
  });

  // The CHIPS run (2026-12-17): lda.gov was too busy to answer every page. What was read is counted, and the card says how much
  // was not; it never reads as the whole count.
  it("lda.gov too busy to finish: counted from what was read, with how much was not", async () => {
    const part = async () => ({ status: "ok" as const, rows: [filing(1, 2026, 3, 1377), filing(2, 2026, 4, 1377)], fetchedAt: "x", truncated: { fetched: 2, reason: "source_busy" as const, read: 50, of: 508 } });
    const r = await billLoader({ db, sources: sources(bill("1377"), part) })("bill:s1377-119");
    expect(r?.lobbying).toMatchObject({ status: "ok", busy: { read: 400, of: 4064, searches: 8, numbers: "part", posted: { from: "2026-09-20", to: "2026-09-20" } } }); // 8 searches, each read 50 of 508
    if (r?.lobbying.status !== "ok") return;
    expect(r.lobbying.rows).toHaveLength(2);
  });

  // Job D: a busy list is kept five minutes. Served from the cache it says when it was read; Try again (busyKeepMs 0) reads again.
  it("a busy list asked again within five minutes is the kept one, with when it was read; Try again reads it again", async () => {
    let calls = 0;
    const part = async () => (calls++, { status: "ok" as const, rows: [filing(1, 2026, 3, 1379)], fetchedAt: "2026-12-17T10:00:00.000Z", truncated: { fetched: 1, reason: "source_busy" as const, read: 50, of: 508 } });
    const fresh = await billLoader({ db, sources: sources(bill("1379"), part) })("bill:s1379-119");
    expect(fresh?.lobbying).toMatchObject({ status: "ok", busy: { read: 400 } });
    expect(fresh?.lobbying.status === "ok" && fresh.lobbying.busy).not.toHaveProperty("readAt");
    const sent = calls;
    const again = await billLoader({ db, sources: sources(bill("1379"), part) })("bill:s1379-119");
    expect(calls).toBe(sent);
    expect(again?.lobbying).toMatchObject({ status: "ok", busy: { read: 400, readAt: "2026-12-17T10:00:00.000Z" } });
    const retried = await billLoader({ db, sources: sources(bill("1379"), part), busyKeepMs: 0 })("bill:s1379-119");
    expect(calls).toBeGreaterThan(sent);
    expect(retried?.lobbying.status === "ok" && retried.lobbying.busy).not.toHaveProperty("readAt");
  });

  it("the title read again when a cached record predates titles, so the count checks the number against every title", async () => {
    let calls = 0;
    const old = { ...TRAIN, number: "1378" };
    delete (old as { titles?: unknown }).titles;
    const first = billLoader({ db, sources: sources(async () => (calls++, { status: "ok", rows: [old], fetchedAt: "2026-12-17T10:00:00.000Z" })) });
    await first("bill:s1378-119");
    const before = calls;
    const again = billLoader({ db, sources: sources(async () => (calls++, { status: "ok", rows: [{ ...old, titles: ["TRAIN Act"] }], fetchedAt: "2026-12-17T11:00:00.000Z" })) });
    expect((await again("bill:s1378-119"))?.bill).toMatchObject({ status: "ok", bill: { titles: ["TRAIN Act"] } });
    expect(calls).toBe(before + 1);
  });

  it("lda.gov asked us to wait, or did not answer: not counted, with the wait when it gave one", async () => {
    const limited = billLoader({ db, sources: sources(bill("1369"), async () => ({ status: "could_not_check", source: "lda", reason: "rate_limited", retryAfterSec: 40 })) });
    expect((await limited("bill:s1369-119"))?.lobbying).toEqual({ status: "not_counted", reason: "rate_limited", retryAfterSec: 40 });
    const down = billLoader({ db, sources: sources(bill("1370"), async () => ({ status: "could_not_check", source: "lda", reason: "server_error" })) });
    expect((await down("bill:s1370-119"))?.lobbying).toEqual({ status: "not_counted", reason: "could_not_check" });
  });

  it("a slow count does not hold up the card: the bill comes back, the count is late, and the cache still fills", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    let calls = 0;
    const slow = async () => (calls++, await gate, { status: "ok" as const, rows: [filing(7, 2026, 2, 1371)], fetchedAt: "x" });
    const load = billLoader({ db, sources: sources(bill("1371"), slow) }, { timeoutMs: 50 });
    const r = await load("bill:s1371-119");
    expect(r?.bill.status).toBe("ok");
    expect(r?.lobbying).toEqual({ status: "not_counted", reason: "late" });
    release();
    await new Promise((r) => setTimeout(r, 200));
    const again = await load("bill:s1371-119");
    expect(again?.lobbying).toMatchObject({ status: "ok", rows: [expect.anything()] });
    // Three spellings and the short title in two years, and one look for the found report's amendments (review I8), once:
    // the second open read the cache.
    expect(calls).toBe(9);
  });

  // T30a: the card said 271 forms beside the panel's 281 on record. The card counts, once, the filings an earlier read of the same
  // bill holds that this search did not return, and says how many. Quality review 5: "held" is read from the bill's own saved
  // searches (by ref, indexed), not by scanning every cached filing, so the card and the panel read the same set.
  it("counts the filings an earlier read of the bill holds, which this search did not return", async () => {
    const held = { ...filing(60, 2026, 2, 1374), filing_uuid: "00000000-0000-4000-8000-000000000060" };
    await putRecords(db, [{ ref: `lda:${held.filing_uuid}` as never, source: "lda", nativeId: held.filing_uuid, url: "https://lda.gov/filings/public/filing/60/print/", fetchedAt: "2026-12-17T00:00:00.000Z", payload: held }]);
    await db.insert(syncRuns).values({ source: "lda", query: "bills-all/119/s1374", status: "ok", rows: 1, refs: { refs: [`lda:${held.filing_uuid}`], fetchedAt: "2026-12-17T00:00:00.000Z" } });
    const found = filing(61, 2026, 3, 1374);
    const r = await billLoader({ db, sources: sources(bill("1374"), ok([found])) })("bill:s1374-119");
    expect(r?.lobbying).toMatchObject({ status: "ok", alsoHeld: 1 });
    if (r?.lobbying.status === "ok") expect(r.lobbying.rows.map((x) => x.ref).sort()).toEqual([`lda:${found.filing_uuid}`, `lda:${held.filing_uuid}`].sort());
  });

  // Review C1: a filing whose period ended before the bill was introduced cannot be about it (the 119th Congress's S. 1367 was
  // introduced 2025-04-09; a Q1 2025 filing that names "S. 1367" covers January to March). It is not counted.
  it("leaves out a filing whose period ended before the bill was introduced, and one that ties the number to another Act", async () => {
    const q1 = filing(70, 2025, 1, 1375);
    const q2 = filing(71, 2025, 2, 1375);
    const other = { ...filing(72, 2025, 3, 1375), lobbying_activities: [{ general_issue_code: "SCI", description: "S. 1375, CHIPS and Science Act" }] };
    const r = await billLoader({ db, sources: sources(bill("1375", "2025-04-09"), async (q) => ok(q.filing_year === 2025 ? [q1, q2, other] : [])()) })("bill:s1375-119");
    expect(r?.lobbying.status).toBe("ok");
    if (r?.lobbying.status === "ok") expect(r.lobbying.rows.map((x) => x.ref)).toEqual([`lda:${q2.filing_uuid}`]);
  });

  it("the bill's own record could not be read: not counted, since no filing's dates can be checked against it", async () => {
    const r = await billLoader({ db, sources: sources(async () => ({ status: "could_not_check", source: "congress", reason: "server_error" }), ok([filing(80, 2026, 2, 1376)])) })("bill:s1376-119");
    // Fix 4b (2026-12-18): it is Congress.gov that did not answer, and the card must not say lda.gov did.
    expect(r?.lobbying).toEqual({ status: "not_counted", reason: "bill_record" });
  });

  // Rules review I2: Congress.gov answered that there is no such bill. That is a result, not a failure, and is never worded as
  // "Congress.gov did not answer".
  it("Congress.gov has no bill with this number: not counted as no_bill, kept apart from a read that failed", async () => {
    const r = await billLoader({ db, sources: sources(async () => ({ status: "none", fetchedAt: "2026-12-18T00:00:00.000Z" }), ok([filing(81, 2026, 2, 9999)])) })("bill:s9999-119");
    expect(r?.lobbying).toEqual({ status: "not_counted", reason: "no_bill" });
  });

  // Fix 4a (2026-12-18): the live card gave a read window of "October 2021 to January 2022" beside bars drawn from other forms.
  // The window is now the posted days of the very rows the card counts, held filings included.
  it("a busy list's read window is the posted days of the rows the card counts", async () => {
    const held = { ...filing(90, 2026, 1, 1369), filing_uuid: "00000000-0000-4000-8000-000000000090" };
    await putRecords(db, [{ ref: `lda:${held.filing_uuid}` as never, source: "lda", nativeId: held.filing_uuid, url: "https://lda.gov/filings/public/filing/90/print/", fetchedAt: "2026-12-17T00:00:00.000Z", payload: held }]);
    await db.insert(syncRuns).values({ source: "lda", query: "bills-all/119/s1369", status: "ok", rows: 1, refs: { refs: [`lda:${held.filing_uuid}`], fetchedAt: "2026-12-17T00:00:00.000Z" } });
    const part = async () => ({ status: "ok" as const, rows: [filing(91, 2026, 3, 1369)], fetchedAt: "x", truncated: { fetched: 1, reason: "source_busy" as const, read: 50, of: 508, posted: { from: "2021-10-01", to: "2022-01-31" } } });
    const r = await billLoader({ db, sources: sources(bill("1369"), part) })("bill:s1369-119");
    expect(r?.lobbying).toMatchObject({ status: "ok", busy: { posted: { from: "2026-03-20", to: "2026-09-20" } } });
  });

  it("no filing names the bill: counted, zero", async () => {
    const r = await billLoader({ db, sources: sources(bill("1372")) })("bill:s1372-119");
    expect(r?.lobbying).toEqual({ status: "ok", rows: [], searched: ['"S. 1372"', '"S.1372"', '"S 1372"', '"TRAIN Act"'] });
  });
});
