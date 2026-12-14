import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nodeId } from "@/lib/domain";
import { checkLink } from "@/lib/map/check-link";
import type { LdaFiling } from "@/lib/sources/lda";
import { asRecord } from "./helpers";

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

  it("is solid when the filing shows both the bill and the client", () => {
    const r = checkLink(link(nodeId("client", "146969"), CHAMBER), asRecord(filing(CHAMBER)));
    expect(r).toEqual({ verdict: "solid" });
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
});
