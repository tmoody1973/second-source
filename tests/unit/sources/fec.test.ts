import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCommittee, getContributionsFrom, getForm1, getReceipts } from "@/lib/sources/fec";

const fx = (p: string) => readFileSync(`tests/fixtures/fec/${p}`, "utf8");
const json = (body: string, status = 200) => new Response(body, { status });

beforeEach(() => vi.stubEnv("FEC_API_KEY", "test-key-not-real"));
afterEach(() => vi.unstubAllEnvs());

describe("getCommittee", () => {
  it("returns the affiliated name and the lobbyist-registrant flag", async () => {
    const r = await getCommittee("C00521328", { fetchImpl: async () => json(fx("committee-C00521328.json")) });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.rows[0]).toMatchObject({
      committee_id: "C00521328",
      affiliated_committee_name: "TNC (US) HOLDINGS, INC.",
      lobbyist_registrant_pac: true,
      lobbyist_registrant_pac_raw: "E",
    });
  });

  const withFields = (file: string, over: Record<string, unknown>) => {
    const j = JSON.parse(fx(file));
    j.results[0] = { ...j.results[0], ...over };
    return JSON.stringify(j);
  };
  const flag = async (body: string) => {
    const r = await getCommittee("C1", { fetchImpl: async () => json(body) });
    if (r.status !== "ok") throw new Error("expected ok");
    return r.rows[0].lobbyist_registrant_pac;
  };

  it("reads lobbyist PAC status from designation B, not from the raw code", async () => {
    expect(await flag(withFields("committee-C00521328.json", {}))).toBe(true);
    expect(await flag(withFields("committee-C00228296.json", {}))).toBe(false);
    expect(await flag(withFields("committee-C00521328.json", { lobbyist_registrant_pac: null }))).toBe(true);
    expect(await flag(withFields("committee-C00228296.json", { lobbyist_registrant_pac: "E" }))).toBe(false);
  });

  it("returns NONE as the recorded affiliated name", async () => {
    const r = await getCommittee("C00228296", { fetchImpl: async () => json(fx("committee-C00228296.json")) });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.rows[0].affiliated_committee_name).toBe("NONE");
    expect(r.rows[0].designation).toBe("U");
  });

  it("is none when OpenFEC has no such committee", async () => {
    const r = await getCommittee("C00000000", { fetchImpl: async () => json(JSON.stringify({ results: [] })) });
    expect(r.status).toBe("none");
  });

  it("reads a 422 as could not check, never none", async () => {
    const r = await getCommittee("bad", { fetchImpl: async () => json("{}", 422) });
    expect(r).toMatchObject({ status: "could_not_check", source: "fec", reason: "bad_request", httpStatus: 422 });
  });

  it("does not call OpenFEC without a key", async () => {
    vi.stubEnv("FEC_API_KEY", "");
    let called = false;
    const r = await getCommittee("C00521328", { fetchImpl: async () => { called = true; return json("{}"); } });
    expect(r).toMatchObject({ status: "could_not_check", source: "fec", reason: "bad_request" });
    expect(called).toBe(false);
  });
});

describe("getReceipts", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `C0000000${i}`);

  it("throws RangeError for more than 10 committee ids and makes no request", async () => {
    let called = false;
    const f = async () => { called = true; return json("{}"); };
    await expect(getReceipts({ committeeIds: ids(11), twoYearPeriod: 2026 }, { fetchImpl: f })).rejects.toThrow(RangeError);
    expect(called).toBe(false);
  });

  it("sends one committee_id per id, the period and the minimum amount", async () => {
    let seen = "";
    const f = async (u: URL | RequestInfo) => { seen = String(u); return json(JSON.stringify({ results: [] })); };
    await getReceipts({ committeeIds: ids(10), twoYearPeriod: 2026, minAmount: 500 }, { fetchImpl: f as typeof fetch });
    const u = new URL(seen);
    expect(u.searchParams.getAll("committee_id")).toHaveLength(10);
    expect(u.searchParams.get("two_year_transaction_period")).toBe("2026");
    expect(u.searchParams.get("min_amount")).toBe("500");
  });

  it("labels each row by who filed it and carries its own pdf_url", async () => {
    const r = await getReceipts(
      { committeeIds: ["C00415331"], twoYearPeriod: 2026 },
      { maxPages: 1, fetchImpl: async () => json(fx("schedule-a-sample.json")) },
    );
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.rows).toHaveLength(20);
    const f3 = r.rows.find((x) => x.filing_form === "F3");
    const f3x = r.rows.find((x) => x.filing_form === "F3X");
    expect(f3?.filedBy).toBe("campaign");
    expect(f3x?.filedBy).toBe("committee");
    for (const row of r.rows) expect(row.pdf_url).toMatch(/^https:\/\/docquery\.fec\.gov\//);
  });

  it("follows last_indexes to the next page and stops at an empty page", async () => {
    const urls: string[] = [];
    const f = async (u: URL | RequestInfo) => {
      urls.push(String(u));
      return json(urls.length === 1 ? fx("schedule-a-sample.json") : JSON.stringify({ results: [], pagination: {} }));
    };
    const r = await getReceipts({ committeeIds: ["C00415331"], twoYearPeriod: 2026 }, { fetchImpl: f as typeof fetch });
    expect(r.status).toBe("ok");
    expect(urls).toHaveLength(2);
    expect(new URL(urls[1]).searchParams.get("last_index")).toBe("4121920251299470615");
  });

  it("reads a 422 as could not check, never none", async () => {
    const r = await getReceipts({ committeeIds: ["C1"], twoYearPeriod: 2026 }, { fetchImpl: async () => json("{}", 422) });
    expect(r).toMatchObject({ status: "could_not_check", source: "fec" });
  });

  it("is none when the page is empty and does not log a key", async () => {
    const r = await getReceipts({ committeeIds: ["C1"], twoYearPeriod: 2026 }, { fetchImpl: async () => json(JSON.stringify({ results: [] })) });
    expect(r.status).toBe("none");
  });

  const page = (rows: Record<string, unknown>[], cursor: Record<string, string> | null = null) =>
    JSON.stringify({ results: rows, pagination: { last_indexes: cursor } });
  const base = { sub_id: "1", committee_id: "C1", contribution_receipt_amount: 10, filing_form: "F3", pdf_url: "https://docquery.fec.gov/x" };
  const one = async (row: Record<string, unknown>) => {
    const r = await getReceipts({ committeeIds: ["C1"], twoYearPeriod: 2026 }, { fetchImpl: async () => json(page([base, row])) });
    if (r.status !== "ok") throw new Error("expected ok");
    return r.rows;
  };

  it("never guesses: no filing_form is unknown, no pdf_url is null", async () => {
    const rows = await one({ ...base, sub_id: "2", filing_form: undefined, pdf_url: undefined });
    const r2 = rows.find((x) => x.sub_id === "2");
    expect(r2?.filedBy).toBe("unknown");
    expect(r2?.pdf_url).toBeNull();
    expect((await one({ ...base, sub_id: "3", filing_form: "F99", pdf_url: "" })).find((x) => x.sub_id === "3")).toMatchObject({ filedBy: "unknown", pdf_url: null });
  });

  it("drops rows that cannot be cited: no sub_id, no committee_id, non-numeric amount", async () => {
    expect(await one({ ...base, sub_id: undefined })).toHaveLength(1);
    expect(await one({ ...base, sub_id: "2", committee_id: undefined })).toHaveLength(1);
    expect(await one({ ...base, sub_id: "2", contribution_receipt_amount: "abc" })).toHaveLength(1);
    expect(await one({ ...base, sub_id: "2", contribution_receipt_amount: undefined })).toHaveLength(1);
  });

  it("discloses truncation at the page cap, and only then", async () => {
    let n = 0;
    const endless = async () => json(page([{ ...base, sub_id: String(++n) }], { last_index: "9" }));
    const cut = await getReceipts({ committeeIds: ["C1"], twoYearPeriod: 2026 }, { maxPages: 1, fetchImpl: endless });
    expect(cut).toMatchObject({ status: "ok", truncated: { fetched: 1, reason: "page_cap" } });
    const done = await getReceipts({ committeeIds: ["C1"], twoYearPeriod: 2026 }, { maxPages: 1, fetchImpl: async () => json(page([base])) });
    expect(done.status).toBe("ok");
    expect(done).not.toHaveProperty("truncated");
  });
});

describe("getContributionsFrom", () => {
  it("asks for rows whose contributor is the PAC and maps who filed them", async () => {
    const f = vi.fn(async () => json(fx("contributions-from-C00227546.json")));
    const r = await getContributionsFrom({ committeeId: "C00227546", twoYearPeriod: 2026, maxPages: 1 }, { fetchImpl: f as typeof fetch });
    if (r.status !== "ok") throw new Error("expected ok");
    const url = new URL((f.mock.calls[0] as unknown as [URL])[0]);
    expect(url.searchParams.get("contributor_id")).toBe("C00227546");
    expect(url.searchParams.get("committee_id")).toBeNull();
    expect(url.searchParams.get("two_year_transaction_period")).toBe("2026");
    expect(r.rows.map((x) => [x.committee_id, x.amount, x.filedBy])).toEqual([
      ["C00956979", 5000, "committee"],
      ["C00607200", 1000, "campaign"],
      ["C00409003", 5000, "committee"],
    ]);
    expect(r.rows[0].pdf_url).toMatch(/^https:\/\/docquery\.fec\.gov\//);
    expect(r.truncated).toEqual({ fetched: 3, reason: "page_cap" }); // the fixture page says more pages follow
  });

  it("drops uncitable rows, is none when empty, and reads 422 as could not check", async () => {
    const bad = JSON.stringify({ results: [{ sub_id: "1", committee_id: "C1", contribution_receipt_amount: "x" }] });
    expect((await getContributionsFrom({ committeeId: "C1", twoYearPeriod: 2026 }, { fetchImpl: async () => json(bad) })).status).toBe("none");
    expect((await getContributionsFrom({ committeeId: "C1", twoYearPeriod: 2026 }, { fetchImpl: async () => json(JSON.stringify({ results: [] })) })).status).toBe("none");
    expect(await getContributionsFrom({ committeeId: "C1", twoYearPeriod: 2026 }, { fetchImpl: async () => json("{}", 422) })).toMatchObject({ status: "could_not_check", httpStatus: 422 });
  });
});

describe("getForm1", () => {
  it("returns the latest Form 1 with its own pdf_url, keeping the filing row", async () => {
    const f = vi.fn(async () => json(fx("filings-f1-C00521328.json")));
    const r = await getForm1("C00521328", { fetchImpl: f as typeof fetch });
    if (r.status !== "ok") throw new Error("expected ok");
    const url = new URL((f.mock.calls[0] as unknown as [URL])[0]);
    expect(url.searchParams.get("form_type")).toBe("F1");
    expect(url.searchParams.get("committee_id")).toBe("C00521328");
    expect(r.rows[0]).toMatchObject({ committee_id: "C00521328", pdf_url: "https://docquery.fec.gov/pdf/968/202301109574639968/202301109574639968.pdf" });
    expect(r.rows[0].filing).toMatchObject({ form_type: "F1", sub_id: expect.any(String) });
  });

  it("is none when there is no Form 1 with a pdf_url", async () => {
    expect((await getForm1("C1", { fetchImpl: async () => json(JSON.stringify({ results: [] })) })).status).toBe("none");
    const noPdf = JSON.stringify({ results: [{ form_type: "F1", pdf_url: null }] });
    expect((await getForm1("C1", { fetchImpl: async () => json(noPdf) })).status).toBe("none");
  });
});
