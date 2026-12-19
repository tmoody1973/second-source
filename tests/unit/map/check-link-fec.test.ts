import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nodeId } from "@/lib/domain";
import type { RecordRef } from "@/lib/domain";
import { checkLink, type FecCheck } from "@/lib/map/check-link";
import type { SourceRecord } from "@/lib/records/cache";
import type { FecCandidateCommittee, FecDisbursement } from "@/lib/sources/fec";

// Real OpenFEC rows recorded 2026-12-18 (tests/fixtures/fec): the Anthropic PAC's Schedule B and the committees FEC files
// under candidate ids. Rows are mapped to the FecDisbursement shape by hand, field for field. Variants are labelled IN-MEMORY.
const fx = (p: string) => JSON.parse(readFileSync(`tests/fixtures/fec/${p}`, "utf8")) as { results: Record<string, unknown>[] };
const PAC = "C00946111";
const WARNER = { candidate: "S6VA00093", committee: "C00438713" };
const RICKETTS = { candidate: "S6NE00129", committee: "C00832436" };
const RISCH_COMMITTEE = "C00440362"; // in the PAC's Schedule B, but FEC's recorded committee list has no entry for it

const disb = (recipient: string): FecDisbursement => {
  const raw = fx("schedule-b-C00946111-2026-page1.json").results.concat(fx("schedule-b-C00946111-2026-page2.json").results).find((r) => r.recipient_committee_id === recipient)!;
  return {
    sub_id: String(raw.sub_id), committee_id: String(raw.committee_id), recipient_committee_id: String(raw.recipient_committee_id),
    recipient_name: String(raw.recipient_name), amount: Number(raw.disbursement_amount), date: raw.disbursement_date as string,
    description: (raw.disbursement_description as string | null) ?? null, memo_code: (raw.memo_code as string | null) ?? null,
    line_number: String(raw.line_number), pdf_url: String(raw.pdf_url),
  };
};
const committees: FecCandidateCommittee[] = fx("committees-by-candidate-2026.json").results.map((c) => ({
  committee_id: String(c.committee_id), name: String(c.name), designation: String(c.designation), committee_type: String(c.committee_type),
  link: "candidate" as const, candidate_ids: c.candidate_ids as string[],
}));
const rec = (payload: unknown, sub: string): SourceRecord => ({ ref: `fec:${sub}` as RecordRef, source: "fec", nativeId: sub, url: "https://api.open.fec.gov/v1/", fetchedAt: "2026-12-18T00:00:00.000Z", payload });
const line = (sub: string) => ({ from: nodeId("fec_committee", PAC), to: nodeId("member", "W000805"), recordRef: `fec:${sub}`, relationship: "donated_to" as const });
const fec = (memberFecIds: string[], list: readonly FecCandidateCommittee[] = committees): FecCheck => ({ pacCommitteeId: PAC, memberFecIds, committees: list });

describe("checkLink for an FEC Schedule B row", () => {
  it("is solid for a row to the member's own committee", () => {
    const d = disb(WARNER.committee);
    expect(checkLink(line(d.sub_id), rec(d, d.sub_id), null, fec([WARNER.candidate]))).toEqual({ verdict: "solid", via: "candidate" });
  });
  it("is solid, via sponsor, for a gift to a leadership PAC the member sponsors (real recorded sponsor-linked committee; the row's recipient id is IN-MEMORY)", () => {
    const c = fx("committees-by-sponsor-2026.json").results.find((r) => r.committee_id === "C00832469")!;
    const lead: FecCandidateCommittee = {
      committee_id: String(c.committee_id), name: String(c.name), designation: String(c.designation), committee_type: String(c.committee_type),
      link: "sponsor", candidate_ids: c.sponsor_candidate_ids as string[],
    };
    const d = { ...disb(WARNER.committee), recipient_committee_id: lead.committee_id, recipient_name: lead.name };
    expect(checkLink(line(d.sub_id), rec(d, d.sub_id), null, fec(["S4IN00196"], [...committees, lead]))).toEqual({ verdict: "solid", via: "sponsor" });
    expect(checkLink(line(d.sub_id), rec(d, d.sub_id), null, fec([WARNER.candidate], [...committees, lead]))).toMatchObject({ verdict: "dropped" });
  });
  it("is solid when the roster lists several FEC ids and one of them is the committee's", () => {
    const d = disb(WARNER.committee);
    expect(checkLink(line(d.sub_id), rec(d, d.sub_id), null, fec(["S0XX00000", WARNER.candidate]))).toEqual({ verdict: "solid", via: "candidate" });
  });
  // Final review 10 (ledger Task 2 L20): an empty id on both sides is not a shared identifier (rule 3).
  it("is dropped when the only 'shared' id is an empty string (IN-MEMORY: blank candidate id on both sides)", () => {
    const d = disb(WARNER.committee);
    const blank = committees.map((c) => (c.committee_id === WARNER.committee ? { ...c, candidate_ids: [" "] } : c));
    expect(checkLink(line(d.sub_id), rec(d, d.sub_id), null, fec([" "], blank))).toEqual({ verdict: "dropped", reason: "record_does_not_show_link" });
    expect(checkLink(line(d.sub_id), rec({ ...d, committee_id: "" }, d.sub_id), null, { ...fec([WARNER.candidate]), pacCommitteeId: "" })).toMatchObject({ verdict: "dropped" });
  });
  it("is dropped for a row to another member's committee", () => {
    const d = disb(RICKETTS.committee);
    expect(checkLink(line(d.sub_id), rec(d, d.sub_id), null, fec([WARNER.candidate]))).toEqual({ verdict: "dropped", reason: "record_does_not_show_link" });
  });
  it("is dropped when the recipient committee is not among the member's committees (FEC files it under no candidate we asked for)", () => {
    const d = disb(RISCH_COMMITTEE);
    expect(checkLink(line(d.sub_id), rec(d, d.sub_id), null, fec([WARNER.candidate]))).toMatchObject({ verdict: "dropped" });
  });
  it("is dropped for a committee whose record names no candidate id (IN-MEMORY variant of a recorded committee)", () => {
    const d = disb(WARNER.committee);
    const none = committees.map((c) => (c.committee_id === WARNER.committee ? { ...c, candidate_ids: [] } : c));
    expect(checkLink(line(d.sub_id), rec(d, d.sub_id), null, fec([WARNER.candidate], none))).toMatchObject({ verdict: "dropped" });
  });
  it("never matches on the recipient name (IN-MEMORY variant: right name, wrong id)", () => {
    const d = { ...disb(WARNER.committee), recipient_committee_id: "C99999999" };
    expect(checkLink(line(d.sub_id), rec(d, d.sub_id), null, fec([WARNER.candidate]))).toMatchObject({ verdict: "dropped" });
  });
  it("is dropped when the row was filed by a different committee than the stated PAC (IN-MEMORY variant)", () => {
    const d = { ...disb(WARNER.committee), committee_id: "C00000001" };
    expect(checkLink(line(d.sub_id), rec(d, d.sub_id), null, fec([WARNER.candidate]))).toMatchObject({ verdict: "dropped" });
  });
  it("is dropped when the line's PAC end is not the stated PAC id", () => {
    const d = disb(WARNER.committee);
    const other = { ...line(d.sub_id), from: nodeId("fec_committee", "C00000001") };
    expect(checkLink(other, rec(d, d.sub_id), null, fec([WARNER.candidate]))).toMatchObject({ verdict: "dropped" });
  });
  it("is dropped without an amount or without a date (IN-MEMORY variants)", () => {
    const d = disb(WARNER.committee);
    expect(checkLink(line(d.sub_id), rec({ ...d, date: null }, d.sub_id), null, fec([WARNER.candidate]))).toMatchObject({ verdict: "dropped" });
    expect(checkLink(line(d.sub_id), rec({ ...d, amount: Number.NaN }, d.sub_id), null, fec([WARNER.candidate]))).toMatchObject({ verdict: "dropped" });
  });
  it("is dropped with no member ids, an empty committee list, or no FEC input at all", () => {
    const d = disb(WARNER.committee);
    expect(checkLink(line(d.sub_id), rec(d, d.sub_id), null, fec([]))).toMatchObject({ verdict: "dropped" });
    expect(checkLink(line(d.sub_id), rec(d, d.sub_id), null, fec([WARNER.candidate], []))).toMatchObject({ verdict: "dropped" });
    expect(checkLink(line(d.sub_id), rec(d, d.sub_id))).toMatchObject({ verdict: "dropped" });
  });
  it("is never a line for a Schedule A employee-gift row", () => {
    const a = fx("schedule-a-employer-anthropic-C00438713.json").results[0]!;
    const r = checkLink(line(String(a.sub_id)), rec({ ...a, amount: a.contribution_receipt_amount, date: a.contribution_receipt_date }, String(a.sub_id)), null, fec([WARNER.candidate]));
    expect(r).toEqual({ verdict: "dropped", reason: "record_does_not_show_link" });
  });
  it("only backs donated_to between a committee and a member", () => {
    const d = disb(WARNER.committee);
    expect(checkLink({ ...line(d.sub_id), relationship: "hired" }, rec(d, d.sub_id), null, fec([WARNER.candidate]))).toMatchObject({ verdict: "dropped" });
    expect(checkLink({ ...line(d.sub_id), to: nodeId("client", "1") }, rec(d, d.sub_id), null, fec([WARNER.candidate]))).toMatchObject({ verdict: "dropped" });
  });
  it("an lda.gov filing still never backs donated_to", () => {
    const d = disb(WARNER.committee);
    expect(checkLink(line(d.sub_id), { ...rec(d, d.sub_id), source: "lda" }, null, fec([WARNER.candidate]))).toMatchObject({ verdict: "dropped" });
  });
});
