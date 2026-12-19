import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getBill } from "@/lib/sources/congress";

const fx = (n: string) => JSON.parse(readFileSync(`tests/fixtures/congress/${n}`, "utf8"));
/** Routes the recorded parts of a bill by URL path; a fixture recorded before summaries were read has none. */
const route = (rec: Record<string, unknown>) => async (u: URL | RequestInfo) => {
  const p = new URL(String(u)).pathname;
  const part = p.endsWith("/actions") ? rec.actions : p.endsWith("/cosponsors") ? rec.cosponsors : p.endsWith("/committees") ? rec.committees : p.endsWith("/summaries") ? (rec.summaries ?? { summaries: [], pagination: { count: 0 } }) : p.endsWith("/titles") ? (rec.titles ?? { titles: [], pagination: { count: 0 } }) : rec.bill;
  return new Response(JSON.stringify(part));
};

beforeEach(() => vi.stubEnv("CONGRESS_API_KEY", "test-key-not-real"));
afterEach(() => vi.unstubAllEnvs());

describe("getBill", () => {
  it("S.4591 carries its sponsor, committee, cosponsors and the June 24, 2026 Judiciary report", async () => {
    const r = await getBill({ congress: 119, type: "s", number: 4591 }, { fetchImpl: route(fx("s4591-119.json")) as typeof fetch });
    if (r.status !== "ok") throw new Error("expected ok");
    const b = r.rows[0];
    expect(b.title).toBe("NO FAKES Act of 2026");
    expect(b.sponsors[0]).toMatchObject({ bioguideId: "C001088", party: "D", state: "DE" });
    expect(b.committees.map((c) => c.systemCode)).toContain("ssju00");
    expect(b.cosponsors).toHaveLength(15);
    expect(b.latestAction).toMatchObject({ actionDate: "2026-06-24" });
    expect(b.latestAction?.text).toContain("Placed on Senate Legislative Calendar");
    expect(b.actions.some((a) => a.actionDate === "2026-06-24" && /Judiciary/.test(a.text) && /Reported/.test(a.text))).toBe(true);
  });

  it("reads the other recorded bills", async () => {
    for (const [n, type, num] of [["s1367-119.json", "s", 1367], ["hr2794-119.json", "hr", 2794], ["hr8915-119.json", "hr", 8915]] as const) {
      const r = await getBill({ congress: 119, type, number: num }, { fetchImpl: route(fx(n)) as typeof fetch });
      if (r.status !== "ok") throw new Error(`expected ok for ${n}`);
      expect(r.rows[0].number).toBe(String(num));
    }
  });

  it("builds the v3 path, with the key as a parameter", async () => {
    const seen: string[] = [];
    const rec = fx("s4591-119.json");
    const f = async (u: URL | RequestInfo) => { seen.push(String(u)); return route(rec)(u); };
    await getBill({ congress: 119, type: "s", number: 4591 }, { fetchImpl: f as typeof fetch });
    const paths = seen.map((s) => new URL(s).pathname);
    expect(paths).toEqual(expect.arrayContaining(["/v3/bill/119/s/4591", "/v3/bill/119/s/4591/actions", "/v3/bill/119/s/4591/cosponsors", "/v3/bill/119/s/4591/committees", "/v3/bill/119/s/4591/summaries"]));
  });

  // The bill card: Congress's own (CRS) summary, the law number, and cosponsor names and withdrawals as Congress.gov gives them.
  it("reads the CRS summaries and the laws; a bill with no summary yet has an empty list", async () => {
    const r = await getBill({ congress: 119, type: "s", number: 1367 }, { fetchImpl: route(fx("s1367-119.json")) as typeof fetch });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.rows[0].summaries).toHaveLength(1);
    expect(r.rows[0].summaries?.[0]).toMatchObject({ actionDate: "2025-04-09", actionDesc: "Introduced in Senate", versionCode: "00" });
    expect(r.rows[0].summaries?.[0]?.text).toContain("This bill creates a federal intellectual property right");
    expect(r.rows[0].laws).toEqual([]);
    expect(r.rows[0].sponsors[0]).toMatchObject({ firstName: "Christopher", lastName: "Coons" });
    const none = await getBill({ congress: 119, type: "s", number: 2455 }, { fetchImpl: route(fx("s2455-119.json")) as typeof fetch });
    if (none.status !== "ok") throw new Error("expected ok");
    expect(none.rows[0].summaries).toEqual([]);
    expect(none.rows[0].title).toBe("TRAIN Act");
  });

  it("reads a law's number from the bill record", async () => {
    const rec = fx("s146-119.json");
    const r = await getBill({ congress: 119, type: "s", number: 146 }, { fetchImpl: route({ ...rec, cosponsors: { cosponsors: [] }, committees: { committees: [] } }) as typeof fetch });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.rows[0].laws).toEqual([{ number: "119-12", type: "Public Law" }]);
  });

  // The CHIPS run (2026-12-17): a filing that writes "CHIPS Act" or "Supreme Court Security Funding Act" next to H.R. 4346 was
  // checked against the display title alone. Congress.gov keeps every title the bill has carried.
  it("reads every title the bill has carried, once each, as Congress.gov lists them", async () => {
    const rec = { ...fx("s1367-119.json"), titles: fx("titles/hr4346-117.json") };
    const r = await getBill({ congress: 117, type: "hr", number: 4346 }, { fetchImpl: route(rec) as typeof fetch });
    if (r.status !== "ok") throw new Error("expected ok");
    const t = r.rows[0].titles ?? [];
    expect(t).toEqual(expect.arrayContaining(["CHIPS and Science Act", "CHIPS Act of 2022", "Supreme Court Security Funding Act of 2022", "Legislative Branch Appropriations Act, 2022"]));
    expect(new Set(t).size).toBe(t.length);
    expect(t.length).toBe(9); // 19 listed, 10 repeats
  });

  it("a 404 is none", async () => {
    const r = await getBill({ congress: 119, type: "s", number: 99999 }, { fetchImpl: async () => new Response("{}", { status: 404 }) });
    expect(r.status).toBe("none");
  });

  it("a 500 is could not check", async () => {
    const r = await getBill({ congress: 119, type: "s", number: 1 }, { fetchImpl: async () => new Response("{}", { status: 500 }), sleepImpl: async () => {} });
    expect(r).toMatchObject({ status: "could_not_check", source: "congress", reason: "server_error" });
  });

  it("does not call Congress.gov without a key", async () => {
    vi.stubEnv("CONGRESS_API_KEY", "");
    let called = false;
    const r = await getBill({ congress: 119, type: "s", number: 1 }, { fetchImpl: async () => { called = true; return new Response("{}"); } });
    expect(r).toMatchObject({ status: "could_not_check", source: "congress", reason: "bad_request" });
    expect(called).toBe(false);
  });

  it("discloses truncation when a list hits its page cap with more left", async () => {
    const item = (i: number) => ({ actionDate: "2026-01-01", text: `a${i}` });
    const f = async (u: URL | RequestInfo) => {
      const url = new URL(String(u));
      if (url.pathname.endsWith("/actions")) return new Response(JSON.stringify({ actions: Array.from({ length: 250 }, (_, i) => item(i)), pagination: { count: 99999 } }));
      if (url.pathname.endsWith("/cosponsors")) return new Response(JSON.stringify({ cosponsors: [], pagination: { count: 0 } }));
      if (url.pathname.endsWith("/committees")) return new Response(JSON.stringify({ committees: [], pagination: { count: 0 } }));
      if (url.pathname.endsWith("/summaries")) return new Response(JSON.stringify({ summaries: [], pagination: { count: 0 } }));
      if (url.pathname.endsWith("/titles")) return new Response(JSON.stringify({ titles: [], pagination: { count: 0 } }));
      return new Response(JSON.stringify({ bill: { congress: 119, type: "S", number: "1", title: "t" } }));
    };
    const r = await getBill({ congress: 119, type: "s", number: 1 }, { fetchImpl: f as typeof fetch });
    expect(r).toMatchObject({ status: "ok", truncated: { fetched: 2500, reason: "page_cap" } });
  });

  it("has no truncated field when every list is complete", async () => {
    const r = await getBill({ congress: 119, type: "s", number: 4591 }, { fetchImpl: route(fx("s4591-119.json")) as typeof fetch });
    expect(r).not.toHaveProperty("truncated");
  });
});
