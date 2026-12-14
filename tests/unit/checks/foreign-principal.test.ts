import { describe, expect, it } from "vitest";
import { checksFor } from "@/lib/checks";
import type { CheckContext, Lead } from "@/lib/checks/types";
import { filing, huntRows, leadOf } from "./fixture";

const run = (lead: Lead, id: string, ctx: CheckContext) => {
  const d = checksFor("foreign_principal").find((c) => c.id === id);
  if (!d) throw new Error(id);
  return d.run(lead, ctx);
};
const FANUC = "0200656a-c22b-464c-a506-6fe1932e4dde";

describe("foreign_principal checks", () => {
  it("lists fp_line (code) and fp_fara (person)", () => {
    expect(checksFor("foreign_principal").map((c) => [c.id, c.settledBy])).toEqual([["fp_line", "code"], ["fp_fara", "person"]]);
    expect(checksFor("foreign_principal")[0].question).toBe("Is the foreign holding below 20 percent?");
    expect(checksFor("foreign_principal")[1].question).toBe("Is the registrant exempt from FARA because it registered under the lobbying law?");
  });

  it("the FANUC lead (100.00) does not rule it out on the line, and fara needs you with the legal-research sentence", async () => {
    const { fx, rows } = await huntRows(["foreign_principal"]);
    const hr = rows.find((r) => r.filingUuid === FANUC);
    if (!hr) throw new Error("FANUC row missing");
    const lead = leadOf("foreign_principal", hr.row as Record<string, string>, fx.filings);
    expect((await run(lead, "fp_line", fx)).state).toBe("does_not_rule_it_out");
    const fara = await run(lead, "fp_fara", fx);
    expect(fara.state).toBe("needs_you");
    expect(fara.resultText).toContain("This must be confirmed by legal research before it is stated.");
  }, 120_000);

  const filings = [filing({ filing_uuid: "L", client_id: "C1", registrant_id: "R1", registrant_name: "REG ONE", filing_type: "RR" })];
  const at = (pct: string | undefined) =>
    leadOf("foreign_principal", { filing_uuid: "L", foreign_entity: "X LTD", ...(pct === undefined ? {} : { ownership_percentage: pct }) }, filings);
  it("fp_line boundary: under 20 rules it out, 20 and over does not", async () => {
    expect((await run(at("19.99"), "fp_line", { filings })).state).toBe("rules_it_out");
    expect((await run(at("0.00"), "fp_line", { filings })).state).toBe("rules_it_out");
    expect((await run(at("20"), "fp_line", { filings })).state).toBe("does_not_rule_it_out");
    expect((await run(at("20.00"), "fp_line", { filings })).state).toBe("does_not_rule_it_out");
    expect((await run(at("100.00"), "fp_line", { filings })).state).toBe("does_not_rule_it_out");
  });
  it("fp_line needs you when the percentage is empty or unparseable, and could_not_check when the field is absent", async () => {
    expect((await run(at(""), "fp_line", { filings })).state).toBe("needs_you");
    expect((await run(at("n/a"), "fp_line", { filings })).state).toBe("needs_you");
    for (const odd of ["0x10", "1e2", "-5", "5%", ".5", "1,000"]) expect((await run(at(odd), "fp_line", { filings })).state, odd).toBe("needs_you");
    expect((await run(at(" 7.5 "), "fp_line", { filings })).state).toBe("rules_it_out");
    const o = await run(at(undefined), "fp_line", { filings });
    expect(o.state).toBe("could_not_check");
    expect(o.resultText).toContain("ownership_percentage");
  });
  it("fp_fara shows the registration on file for the pair", async () => {
    const o = await run(at("100"), "fp_fara", { filings });
    expect(o.resultText).toContain("REG ONE");
    expect(o.evidenceRefs).toContain("lda:L");
  });
});
