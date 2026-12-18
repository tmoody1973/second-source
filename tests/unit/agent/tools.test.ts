import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { getRecord } from "@/lib/records/cache";
import type { RecordRef } from "@/lib/domain";
import type { LdaFiling } from "@/lib/sources/lda";
import type { SourceResult } from "@/lib/sources/result";
import { getBillTool, getCommitteeMoney, getFilingTool, getMemberTool, searchLobbying, type ToolDeps, type ToolSources } from "@/lib/agent/tools";
import { getLeadTool, getLinks, runHuntsTool, searchAndHunt } from "@/lib/agent/lead-tools";
import { cachedRecords } from "../map/helpers";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
}, 60_000);

const filings = (): LdaFiling[] => [...cachedRecords().values()].map((r) => r.payload as LdaFiling);
const fake = (over: Partial<ToolSources> = {}): ToolDeps => ({
  db,
  now: () => "2026-12-15T00:00:00.000Z",
  sources: {
    searchFilings: async () => ({ status: "none", fetchedAt: "2026-12-15T00:00:00.000Z" }),
    getFiling: async () => ({ status: "none", fetchedAt: "2026-12-15T00:00:00.000Z" }),
    getBill: async () => ({ status: "none", fetchedAt: "2026-12-15T00:00:00.000Z" }),
    getReceipts: async () => ({ status: "none", fetchedAt: "2026-12-15T00:00:00.000Z" }),
    ...over,
  },
});
const hit = (rows: LdaFiling[]): SourceResult<LdaFiling> => ({ status: "ok", rows, fetchedAt: "2026-12-15T00:00:00.000Z" });

describe("search_lobbying", () => {
  it("returns could_not_check as such, never as an empty list", async () => {
    const d = fake({ searchFilings: async () => ({ status: "could_not_check", source: "lda", reason: "rate_limited", retryAfterSec: 30 }) });
    expect(await searchLobbying({ client_name: '"FANUC"' }, d)).toEqual({ status: "could_not_check", source: "lda", reason: "rate_limited", retryAfterSec: 30 });
  });

  it("refuses a search with no filter at all", async () => {
    await expect(searchLobbying({}, fake())).rejects.toThrow(/filter/);
  });

  it("refuses a search whose filters are only whitespace", async () => {
    await expect(searchLobbying({ client_name: "   " }, fake())).rejects.toThrow(/filter/);
  });

  it("returns none when the source was asked and had nothing", async () => {
    const r = await searchLobbying({ client_name: '"NOBODY"' }, fake());
    expect(r.status).toBe("none");
  });

  it("returns every record with a ref that is now in the cache", async () => {
    const rows = filings().slice(0, 3);
    const r = await searchLobbying({ filing_year: 2026 }, fake({ searchFilings: async () => hit(rows) }));
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.records).toHaveLength(3);
    for (const rec of r.records) {
      expect(rec.ref).toMatch(/^lda:/);
      expect(await getRecord(db, rec.ref as RecordRef)).not.toBeNull();
    }
  });

  it("says what amounts are (whole filing, all issues) and gives the lobbyists' filed ids", async () => {
    const r = await searchLobbying({ filing_year: 2026 }, fake({ searchFilings: async () => hit(filings().slice(0, 1)) }));
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.records[0]?.amountNote).toBe("whole filing, all issues");
  });

  it("a second identical search is answered from the cache (the source is not asked again)", async () => {
    let calls = 0;
    const d = fake({ searchFilings: async () => (calls++, hit(filings().slice(0, 2))) });
    await searchLobbying({ filing_year: 2026 }, d);
    await searchLobbying({ filing_year: 2026 }, d);
    expect(calls).toBe(1);
  });
});

describe("get_filing", () => {
  it("passes could_not_check through", async () => {
    const d = fake({ getFiling: async () => ({ status: "could_not_check", source: "lda", reason: "timeout" }) });
    expect(await getFilingTool("abc", d)).toMatchObject({ status: "could_not_check", source: "lda" });
  });
  it("caches the filing under its ref", async () => {
    const f = filings()[0] as LdaFiling;
    const r = await getFilingTool(f.filing_uuid, fake({ getFiling: async () => hit([f]) }));
    expect(r.status).toBe("ok");
    expect(await getRecord(db, `lda:${f.filing_uuid}` as RecordRef)).not.toBeNull();
  });
});

describe("get_bill and get_committee_money", () => {
  it("get_bill reports could_not_check for congress", async () => {
    const d = fake({ getBill: async () => ({ status: "could_not_check", source: "congress", reason: "server_error" }) });
    expect(await getBillTool({ congress: 119, type: "s", number: 1367 }, d)).toMatchObject({ status: "could_not_check", source: "congress" });
  });
  it("get_committee_money keeps only receipts that carry a filing image, and caches them", async () => {
    const row = { sub_id: "1", committee_id: "C1", committee_name: "X PAC", contributor_name: "Y", contributor_id: null, contributor_employer: null, contributor_occupation: null, entity_type: null, memo_code: null, amount: 5, date: "2026-01-01", filing_form: "F3X", filedBy: "committee" as const };
    const d = fake({ getReceipts: async () => ({ status: "ok", fetchedAt: "t", rows: [{ ...row, pdf_url: "https://docquery.fec.gov/pdf/1.pdf" }, { ...row, sub_id: "2", pdf_url: null }] }) });
    const r = await getCommitteeMoney({ committeeId: "C1", twoYearPeriod: 2026 }, d);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.records.map((x) => x.ref)).toEqual(["fec:1"]);
    expect(await getRecord(db, "fec:1" as RecordRef)).not.toBeNull();
  });
});

describe("get_member", () => {
  const roster = { load: async () => undefined, byBioguide: (id: string) => (id === "X000001" ? { bioguide: id, name: "A B", party: "D", state: "NY", chamber: "sen" as const, fec: [], appointed: true } : null), memberMoneyStatus: () => "appointed_no_campaign_records" as const };
  it("an appointed member with no FEC id says so, never zero dollars", async () => {
    const r = await getMemberTool("X000001", roster);
    expect(r).toMatchObject({ status: "ok", campaignRecords: "appointed_no_campaign_records" });
  });
  it("an unknown id is none", async () => expect((await getMemberTool("NOPE", roster)).status).toBe("none"));
});

describe("get_links, run_hunts, get_lead", () => {
  const seed = async () => {
    const fs = filings();
    await searchLobbying({ filing_year: 2026 }, fake({ searchFilings: async () => hit(fs) }));
    return fs.map((f) => f.filing_uuid);
  };
  it("get_links runs candidate links through the server's own check", async () => {
    const ids = await seed();
    const r = await getLinks(db, ids);
    expect(r.links.some((l) => l.relationship === "hired" && l.verdict === "solid")).toBe(true);
    expect(r.links.every((l) => l.recordRef.startsWith("lda:"))).toBe(true);
  });
  it("get_links names filings that are not in the cache instead of guessing", async () => {
    const r = await getLinks(db, ["00000000-0000-4000-8000-000000000000"]);
    expect(r.notInCache).toEqual(["00000000-0000-4000-8000-000000000000"]);
    expect(r.links).toEqual([]);
  });
  it("run_hunts returns saved leads with their checks, and get_lead finds them again", async () => {
    const ids = await seed();
    const r = await runHuntsTool(db, ids);
    if (r.status !== "ok") throw new Error("expected ok");
    for (const l of r.leads) {
      expect(l.steps.length).toBeGreaterThan(0);
      expect(l.steps.filter((s) => s.settledBy === "person").every((s) => s.state === "needs_you")).toBe(true);
      expect(await getLeadTool(db, l.lead.id)).toMatchObject({ status: "ok" });
    }
  });
  it("run_hunts on nothing in the cache says none, not an empty list of leads that look like a result", async () => {
    expect((await runHuntsTool(db, ["00000000-0000-4000-8000-000000000000"])).status).toBe("none");
  });
});

// Task 29: the agent spent a whole model step (5 s) writing 40 uuids back into run_hunts. The search now hunts what it returned.
describe("search_lobbying with its hunts", () => {
  it("returns the filings, and the hunts over the first 40 of them with the uuids it hunted", async () => {
    const fs = filings();
    const r = await searchAndHunt({ filing_year: 2026 }, fake({ searchFilings: async () => hit(fs) }));
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.records.length).toBe(fs.length);
    const uuids = r.records.slice(0, 40).map((x) => x.ref.replace(/^lda:/, ""));
    expect(r.hunts).toMatchObject({ status: "ok", filingUuids: uuids });
    expect(r.hunts.status === "ok" && r.hunts.leads.length).toBeGreaterThan(0);
  });
  it("no records and could_not_check come back as they are, with no hunts", async () => {
    expect(await searchAndHunt({ client_name: "x" }, fake())).toEqual({ status: "none", source: "lda", fetchedAt: "2026-12-15T00:00:00.000Z" });
    const down = await searchAndHunt({ client_name: "y" }, fake({ searchFilings: async () => ({ status: "could_not_check", source: "lda", reason: "timeout" }) }));
    expect(down).toEqual({ status: "could_not_check", source: "lda", reason: "timeout" });
  });
  it("hunts that fail leave the filings standing and say the hunts did not run", async () => {
    const fs = filings();
    const r = await searchAndHunt({ filing_year: 2026 }, fake({ searchFilings: async () => hit(fs) }), async () => {
      throw new Error("db down");
    });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.records.length).toBe(fs.length);
    expect(r.hunts).toEqual({ status: "failed", note: "The lead hunts did not run on these filings. Show no lead." });
  });
});

