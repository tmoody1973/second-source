import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pacEvidence, pacNameMatches } from "@/lib/money/pac-evidence";
import { companyBySlug, type ConfirmedCompany } from "@/lib/money/companies";
import type { FecCommittee } from "@/lib/sources/fec";
import type { OwnContributionReport } from "@/lib/sources/lda";
import type { SourceResult } from "@/lib/sources/result";

const fixture = JSON.parse(readFileSync("tests/fixtures/fec/committee-C00946111.json", "utf8")).results[0];
const FEC: FecCommittee = {
  committee_id: fixture.committee_id, name: fixture.name, affiliated_committee_name: fixture.affiliated_committee_name,
  organization_type: fixture.organization_type, designation: fixture.designation, committee_type: fixture.committee_type,
  lobbyist_registrant_pac: false, lobbyist_registrant_pac_raw: null,
};
const company = companyBySlug("anthropic") as ConfirmedCompany;
const AT = "2026-12-18T00:00:00Z";
const ok = <T,>(rows: T[]): SourceResult<T> => ({ status: "ok", rows, fetchedAt: AT });
const report = (uuid: string, pacs: string[]): OwnContributionReport => ({
  filing_uuid: uuid, filing_type: "MM", filing_year: 2026, filing_period: "mid_year", dt_posted: "2026-07-30",
  url: `https://lda.gov/filings/public/contribution/${uuid}/print/`, registrant: { id: 401108320, name: "ANTHROPIC" }, pacs,
});
const LISTING = "Anthropic PBC Political Action Committee (AnthroPAC)";
const down: SourceResult<never> = { status: "could_not_check", source: "fec", reason: "timeout" };
const run = (fec: SourceResult<FecCommittee>, lda: SourceResult<OwnContributionReport>, co = company) =>
  pacEvidence(co, { getCommittee: async () => fec, getOwnReports: async () => lda });

describe("pacEvidence", () => {
  it("two_sources: FEC's affiliated committee and the company's own LD-203 both name the PAC", async () => {
    const e = await run(ok([FEC]), ok([report("u1", []), report("u2", [LISTING])]));
    expect(e?.grade).toBe("two_sources");
    expect(e?.listedOnCompanyLd203).toEqual([{ filingUuid: "u2", url: "https://lda.gov/filings/public/contribution/u2/print/", listedAs: LISTING }]);
    expect(e?.committee).toEqual({ id: "C00946111", name: FEC.name, affiliatedCommitteeName: "ANTHROPIC PBC" });
    expect(e?.fec).toEqual({ status: "read", mentionsCompany: true });
  });
  it("one_source: only FEC", async () => {
    const e = await run(ok([FEC]), ok([report("u1", [])]));
    expect(e?.grade).toBe("one_source");
    expect(e?.ld203).toEqual({ status: "read", reportsRead: 1, mentionsPac: false });
  });
  it("one_source: only the LD-203 (FEC names no affiliated committee)", async () => {
    const e = await run(ok([{ ...FEC, affiliated_committee_name: "NONE" }]), ok([report("u2", [LISTING])]));
    expect(e?.grade).toBe("one_source");
    expect(e?.fec).toEqual({ status: "read", mentionsCompany: false });
  });
  it("name_only: neither source names it, and a different PAC on the LD-203 does not count", async () => {
    const e = await run(ok([{ ...FEC, affiliated_committee_name: null }]), ok([report("u1", ["Another Company PAC"])]));
    expect(e?.grade).toBe("name_only");
    expect(e?.listedOnCompanyLd203).toEqual([]);
  });
  it("an answered source with nothing to say is read, not unread", async () => {
    const e = await run(ok([{ ...FEC, affiliated_committee_name: null }]), { status: "none", fetchedAt: AT });
    expect(e?.ld203).toEqual({ status: "read", reportsRead: 0, mentionsPac: false });
    expect(e?.grade).toBe("name_only");
  });
  it("an unreadable LD-203 is reported unread and never lowers the grade to name_only", async () => {
    const e = await run(ok([{ ...FEC, affiliated_committee_name: null }]), { ...down, source: "lda" });
    expect(e?.ld203).toEqual({ status: "could_not_check", reason: "timeout" });
    expect(e?.grade).toBe("not_graded");
    expect(e?.unread).toEqual(["ld203"]);
  });
  it("an unreadable source beside one that agrees stays one_source and says the other was not read", async () => {
    const e = await run(ok([FEC]), { ...down, source: "lda" });
    expect(e?.grade).toBe("one_source");
    expect(e?.unread).toEqual(["ld203"]);
  });
  it("an unreadable FEC read falls back to the roster's name for the committee and is unread", async () => {
    const e = await run(down, ok([report("u2", [LISTING])]));
    expect(e?.fec).toEqual({ status: "could_not_check", reason: "timeout" });
    expect(e?.committee.name).toBe(company.candidatePac?.name);
    expect(e?.committee.affiliatedCommitteeName).toBeNull();
    expect(e?.grade).toBe("one_source");
  });
  it("a page-capped LD-203 read that found no listing is unread, so the grade is not_graded, never name_only", async () => {
    const capped: SourceResult<OwnContributionReport> = { status: "ok", rows: [report("u1", [])], fetchedAt: AT, truncated: { fetched: 1, reason: "page_cap" } };
    const e = await run(ok([{ ...FEC, affiliated_committee_name: null }]), capped);
    expect(e?.ld203).toEqual({ status: "could_not_check", reason: "page_cap" });
    expect(e?.unread).toEqual(["ld203"]);
    expect(e?.grade).toBe("not_graded");
  });
  it("a page-capped LD-203 read that did find the listing still counts as a mention", async () => {
    const capped: SourceResult<OwnContributionReport> = { status: "ok", rows: [report("u2", [LISTING])], fetchedAt: AT, truncated: { fetched: 1, reason: "page_cap" } };
    const e = await run(ok([FEC]), capped);
    expect(e?.ld203).toEqual({ status: "read", reportsRead: 1, mentionsPac: true });
    expect(e?.grade).toBe("two_sources");
  });
  it("a company with no candidate PAC has nothing to ask", async () => {
    expect(await run(ok([FEC]), ok([]), { ...company, candidatePac: undefined })).toBeNull();
  });
  it("never produces a link: the evidence has no edge, line or committee id on the company", async () => {
    const e = await run(ok([FEC]), ok([report("u2", [LISTING])]));
    expect(JSON.stringify(e)).not.toMatch(/pacCommitteeId|edge|solid/i);
  });
});

describe("pacNameMatches", () => {
  const name = "ANTHROPIC PBC POLITICAL ACTION COMMITTEE";
  it("matches the committee name as typed, with PAC for Political Action Committee; a parenthesis after it is another name for it", () => {
    expect(pacNameMatches(LISTING, name)).toBe(true);
    expect(pacNameMatches("Anthropic PBC PAC", name)).toBe(true);
  });
  // Final review 10 (ledger Task 4 L38): a name only inside parentheses could be any other committee's note about it, so evidence
  // would look stronger than the filing. The name must stand outside them (or be the whole listing with the brackets dropped).
  it("never matches on a parenthesis alone", () => {
    expect(pacNameMatches("Some Fund (Anthropic PBC PAC)", name)).toBe(false);
    expect(pacNameMatches("AnthroPAC (Anthropic PBC Political Action Committee)", name)).toBe(false);
  });
  it("does not match a different PAC or a partial name", () => {
    expect(pacNameMatches("Anthropic Employees PAC", name)).toBe(false);
    expect(pacNameMatches("", name)).toBe(false);
  });
});
