import { describe, expect, it } from "vitest";
import { checksFor } from "@/lib/checks";
import type { CheckContext, Lead } from "@/lib/checks/types";
import { filing, leadOf } from "./fixture";

const run = (lead: Lead, id: string, ctx: CheckContext) => {
  const d = checksFor("one_shot_whale").find((c) => c.id === id);
  if (!d) throw new Error(id);
  return d.run(lead, ctx);
};
const f = (uuid: string, over: Record<string, string>) => filing({ filing_uuid: uuid, registrant_id: "R1", client_id: "C1", client_name: "ACME ROBOTICS INC", ...over });
const row = { filing_uuid: "L", group_key: "ACME ROBOTICS INC", group_count: "1", group_sum: "5000000", measure: "income", measure_value: "5000000" };

describe("one_shot_whale checks", () => {
  it("lists ow_alias (person) and ow_span (code)", () => {
    expect(checksFor("one_shot_whale").map((c) => [c.id, c.settledBy])).toEqual([["ow_alias", "person"], ["ow_span", "code"]]);
    expect(checksFor("one_shot_whale")[0].question).toBe("Does the client file under another name?");
    expect(checksFor("one_shot_whale")[1].question).toBe("Does the engagement span a registration and a termination?");
  });

  it("ow_span rules it out when the pair has a registration and a termination on file", async () => {
    const filings = [
      f("L", { filing_type: "Q1", filing_type_display: "1st Quarter - Report" }),
      f("RR1", { filing_type: "RR", filing_type_display: "Registration" }),
      f("T1", { filing_type: "1T", filing_type_display: "1st Quarter - Termination" }),
    ];
    const o = await run(leadOf("one_shot_whale", row, filings), "ow_span", { filings });
    expect(o.state).toBe("rules_it_out");
    expect(o.evidenceRefs).toEqual(expect.arrayContaining(["lda:RR1", "lda:T1"]));
  });

  it("ow_span needs both, and only for the same registrant and client", async () => {
    const lead = (filings: ReturnType<typeof f>[]) => leadOf("one_shot_whale", row, filings);
    const onlyReg = [f("L", {}), f("RR1", { filing_type: "RR", filing_type_display: "Registration" })];
    expect((await run(lead(onlyReg), "ow_span", { filings: onlyReg })).state).toBe("does_not_rule_it_out");
    const otherPair = [
      f("L", {}),
      f("RR1", { filing_type: "RR", filing_type_display: "Registration" }),
      f("T1", { filing_type: "1T", filing_type_display: "1st Quarter - Termination", client_id: "C2" }),
    ];
    expect((await run(lead(otherPair), "ow_span", { filings: otherPair })).state).toBe("does_not_rule_it_out");
  });

  it("ow_alias lists other client ids with similar names as near matches, never merging", async () => {
    const filings = [
      f("L", {}),
      f("A", { client_id: "C2", client_name: "ACME ROBOTICS LLC" }),
      f("B", { client_id: "C3", client_name: "ZENITH MINING CORP" }),
    ];
    const o = await run(leadOf("one_shot_whale", row, filings), "ow_alias", { filings });
    expect(o.state).toBe("needs_you");
    expect(o.resultText).toContain("C2");
    expect(o.resultText).toContain("near match");
    expect(o.resultText).not.toContain("C3");
  });

  it("ow_alias with no similar name still waits for a person and says none were found", async () => {
    const filings = [f("L", {})];
    const o = await run(leadOf("one_shot_whale", row, filings), "ow_alias", { filings });
    expect(o.state).toBe("needs_you");
    expect(o.resultText).toMatch(/no other client/i);
  });
});
