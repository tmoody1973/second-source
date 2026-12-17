import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nodeId } from "@/lib/domain";
import { checkLink } from "@/lib/map/check-link";
import type { LdaFiling } from "@/lib/sources/lda";
import { asRecord } from "./helpers";

const NO_FAKES = (() => {
  const b = JSON.parse(readFileSync("tests/fixtures/congress/s1367-119.json", "utf8")).bill.bill;
  return { title: b.title as string, introducedDate: b.introducedDate as string };
})();
const filing = (u: string) => JSON.parse(readFileSync(`tests/fixtures/lda/filings/${u}.json`, "utf8")) as LdaFiling;
const CHAMBER = "3754d07c-7ecc-4531-85c0-e4c3de7642a6";
const VERIZON = "5892e365-0bf8-43f8-ab50-e215ddbdadc7";
const bill = nodeId("bill", "s1367-119");
const link = (to: string, uuid: string, from = bill) => ({
  from, to: to as ReturnType<typeof nodeId>, recordRef: `lda:${uuid}`, relationship: "lobbied_on" as const,
});

describe("checkLink", () => {
  it("drops a link whose record is not on file", () => {
    const r = checkLink(link(nodeId("client", "146969"), "00000000-0000-0000-0000-000000000000"), null);
    expect(r).toEqual({ verdict: "dropped", reason: "record_not_on_file" });
  });

  it("is solid when the filing shows both the bill and the client, checked against the bill's own record", () => {
    const r = checkLink(link(nodeId("client", "146969"), CHAMBER), asRecord(filing(CHAMBER)), NO_FAKES);
    expect(r).toEqual({ verdict: "solid" });
  });

  it("is dashed, never solid, when the bill's own record is not on file to check the filing's dates", () => {
    const r = checkLink(link(nodeId("client", "146969"), CHAMBER), asRecord(filing(CHAMBER)));
    expect(r.verdict).toBe("dashed");
  });

  it("drops a Q1 2025 filing that names S. 1367: its period ended before the bill was introduced (review C1)", () => {
    const ESA = "43876fcf-564b-4783-be19-2512786c6a80";
    const f = JSON.parse(readFileSync(`tests/fixtures/lda/bill-match/${ESA}.json`, "utf8")) as LdaFiling;
    const r = checkLink(link(nodeId("client", String(f.client?.id)), ESA), asRecord(f), NO_FAKES);
    expect(r).toEqual({ verdict: "dropped", reason: "record_does_not_show_link" });
  });

  it("is dashed when the filing ties the number to another Act (2023 CHIPS filing against the 118th Congress's H.R. 4346)", () => {
    const CHIPS = "c6c316ee-48ac-4a7b-ac1a-756e8c53845f";
    const f = JSON.parse(readFileSync(`tests/fixtures/lda/bill-match/${CHIPS}.json`, "utf8")) as LdaFiling;
    const small = JSON.parse(readFileSync("tests/fixtures/congress/hr4346-118.json", "utf8")).bill.bill;
    const r = checkLink(link(nodeId("client", String(f.client?.id)), CHIPS, nodeId("bill", "hr4346-118")), asRecord(f), { title: small.title, introducedDate: small.introducedDate });
    expect(r).toMatchObject({ verdict: "dashed", why: expect.stringContaining("CHIPS and Science Act") });
  });

  it("drops a client that is not on that filing (Paramount)", () => {
    const r = checkLink(link(nodeId("client", "149483"), CHAMBER), asRecord(filing(CHAMBER)));
    expect(r).toEqual({ verdict: "dropped", reason: "record_does_not_show_link" });
  });

  it("drops the Verizon filing for S. 1367 (it names only H.R. 2794)", () => {
    const r = checkLink(link(nodeId("client", "107489"), VERIZON), asRecord(filing(VERIZON)));
    expect(r).toEqual({ verdict: "dropped", reason: "record_does_not_show_link" });
  });

  it("is never solid when only one endpoint appears (flip check target)", () => {
    // client is on the filing, the bill is not
    const r = checkLink(link(nodeId("client", "107489"), VERIZON), asRecord(filing(VERIZON)));
    expect(r.verdict).not.toBe("solid");
  });

  it("solid for registrant and client on one filing, and for a lobbyist it lists", () => {
    const f = filing(CHAMBER);
    const lobbyist = f.lobbying_activities?.flatMap((a) => (a as { lobbyists?: { lobbyist: { id: number } }[] }).lobbyists ?? [])[0]?.lobbyist.id;
    const rec = asRecord(f);
    expect(checkLink({ from: nodeId("registrant", "38756"), to: nodeId("client", "146969"), recordRef: `lda:${CHAMBER}`, relationship: "hired" }, rec)).toEqual({ verdict: "solid" });
    expect(checkLink({ from: nodeId("registrant", "38756"), to: nodeId("lobbyist", String(lobbyist)), recordRef: `lda:${CHAMBER}`, relationship: "lists_lobbyist" }, rec)).toEqual({ verdict: "solid" });
    expect(checkLink({ from: nodeId("registrant", "38756"), to: nodeId("lobbyist", "1"), recordRef: `lda:${CHAMBER}`, relationship: "lists_lobbyist" }, rec)).toEqual({ verdict: "dropped", reason: "record_does_not_show_link" });
  });

  it("never draws a lead, a member on an lda filing, or an untyped id as solid", () => {
    const rec = asRecord(filing(CHAMBER));
    const base = { recordRef: `lda:${CHAMBER}`, relationship: "lobbied_on" as const };
    const dropped = { verdict: "dropped", reason: "record_does_not_show_link" };
    expect(checkLink({ ...base, from: nodeId("lead", "abc"), to: nodeId("client", "146969") }, rec)).toEqual(dropped);
    expect(checkLink({ ...base, from: nodeId("member", "G000608"), to: nodeId("client", "146969") }, rec)).toEqual(dropped);
    expect(checkLink({ ...base, from: "dla" as never, to: nodeId("client", "146969") }, rec)).toEqual(dropped);
  });

  it("a web result (not an lda/fec/congress/senate ref) is never on file, even with a record", () => {
    const rec = asRecord(filing(CHAMBER));
    const r = checkLink({ from: nodeId("client", "146969"), to: nodeId("registrant", "38756"), recordRef: "https://example.com/story", relationship: "hired" }, rec);
    expect(r).toEqual({ verdict: "dropped", reason: "record_not_on_file" });
  });

  describe("relationship and endpoint kinds must fit (rule 1)", () => {
    const rec = () => asRecord(filing(CHAMBER));
    const dropped = { verdict: "dropped", reason: "record_does_not_show_link" };
    const ref = `lda:${CHAMBER}`;
    const client = nodeId("client", "146969");
    const reg = nodeId("registrant", "38756");

    it("a client to bill link claiming sponsored is dropped even though the filing names both", () => {
      expect(checkLink({ from: client, to: bill, recordRef: ref, relationship: "sponsored" }, rec())).toEqual(dropped);
    });
    it("registrant to client claiming lobbied_on is dropped; client to client is dropped; a link to itself is dropped", () => {
      expect(checkLink({ from: reg, to: client, recordRef: ref, relationship: "lobbied_on" }, rec())).toEqual(dropped);
      expect(checkLink({ from: client, to: nodeId("client", "146969"), recordRef: ref, relationship: "hired" }, rec())).toEqual(dropped);
      expect(checkLink({ from: reg, to: nodeId("registrant", "38756"), recordRef: ref, relationship: "hired" }, rec())).toEqual(dropped);
    });
    it("each allowed pair is solid, in either direction where the rule says so", () => {
      expect(checkLink({ from: client, to: reg, recordRef: ref, relationship: "hired" }, rec())).toEqual({ verdict: "solid" });
      expect(checkLink({ from: reg, to: bill, recordRef: ref, relationship: "lobbied_on" }, rec(), NO_FAKES)).toEqual({ verdict: "solid" });
      expect(checkLink({ from: client, to: bill, recordRef: ref, relationship: "lobbied_on" }, rec(), NO_FAKES)).toEqual({ verdict: "solid" });
      expect(checkLink({ from: bill, to: client, recordRef: ref, relationship: "lobbied_on" }, rec(), NO_FAKES)).toEqual({ verdict: "solid" });
    });
  });

  describe("other sources fail closed", () => {
    const rec = (source: "fec" | "congress" | "senate", payload: unknown) => ({ ...asRecord(filing(CHAMBER)), ref: `${source}:x` as never, source, payload });
    const dropped = { verdict: "dropped", reason: "record_does_not_show_link" };
    it("a congress record listing a member only as a cosponsor does not back a sponsored link", () => {
      const r = rec("congress", { sponsors: [{ bioguideId: "A000001" }], cosponsors: [{ bioguideId: "G000608" }] });
      expect(checkLink({ from: nodeId("member", "G000608"), to: nodeId("bill", "s1367-119"), recordRef: "congress:x", relationship: "sponsored" }, r)).toEqual(dropped);
    });
    it("any fec or senate record is dropped, whatever the ids", () => {
      const r = rec("fec", { committee_id: "C00082040", candidate_id: "H0XX00000" });
      expect(checkLink({ from: nodeId("fec_committee", "C00082040"), to: nodeId("member", "H0XX00000"), recordRef: "fec:x", relationship: "donated_to" }, r)).toEqual(dropped);
      expect(checkLink({ from: nodeId("member", "G000608"), to: nodeId("bill", "s1-119"), recordRef: "senate:x", relationship: "voted_on" }, rec("senate", { member: "G000608" }))).toEqual(dropped);
    });
  });

  it("a filing with no client or registrant never matches the text 'undefined'", () => {
    const f = { ...filing(CHAMBER), client: undefined, registrant: undefined } as unknown as LdaFiling;
    const rec = asRecord(f);
    const ref = `lda:${CHAMBER}`;
    expect(checkLink({ from: nodeId("client", "undefined"), to: nodeId("registrant", "undefined"), recordRef: ref, relationship: "hired" }, rec)).toEqual({ verdict: "dropped", reason: "record_does_not_show_link" });
    expect(checkLink({ from: nodeId("client", "undefined"), to: bill, recordRef: ref, relationship: "lobbied_on" }, rec)).toEqual({ verdict: "dropped", reason: "record_does_not_show_link" });
  });
});
