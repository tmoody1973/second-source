import { beforeAll, describe, expect, it } from "vitest";
import { checksFor } from "@/lib/checks";
import type { CheckContext, Lead } from "@/lib/checks/types";
import { activity, filing, huntRows, leadOf, type Fixture } from "./fixture";

const run = (lead: Lead, id: string, ctx: CheckContext) => {
  const d = checksFor("peer_anomaly").find((c) => c.id === id);
  if (!d) throw new Error(id);
  return d.run(lead, ctx);
};
const RADIUS = "cf029e6d-05a0-4451-9efa-8444890a9ec0";
let fx: Fixture;
let radius: Lead;
beforeAll(async () => {
  const h = await huntRows(["peer_anomaly"]);
  fx = h.fx;
  const row = h.rows.find((r) => r.filingUuid === RADIUS);
  if (!row) throw new Error("Radius row missing");
  radius = leadOf("peer_anomaly", row.row as Record<string, string>, fx.filings);
}, 120_000);

describe("peer_anomaly checks", () => {
  it("lists pa_ytd, pa_amend (code) and pa_merge (person), with the brief's questions", () => {
    expect(checksFor("peer_anomaly").map((c) => [c.id, c.settledBy])).toEqual([
      ["pa_ytd", "code"], ["pa_amend", "code"], ["pa_merge", "person"],
    ]);
    expect(checksFor("peer_anomaly")[0].question).toBe("Is this a year-to-date total rather than one quarter's figure?");
    expect(checksFor("peer_anomaly")[1].question).toBe("Was this filing amended?");
    expect(checksFor("peer_anomaly")[2].question).toBe("Did two registrants merge?");
  });

  it("pa_amend on the Radius filing rules it out, citing its amendment", async () => {
    const o = await run(radius, "pa_amend", fx);
    expect(o.state).toBe("rules_it_out");
    expect(o.evidenceRefs).toContain("lda:0cbc32ed-55c5-4b5f-bede-4eeecc5de51f");
  });

  const base = { registrant_id: "R1", client_id: "C1", filing_year: "2026" };
  const q = (uuid: string, type: string, period: string, income: string, extra: Record<string, string> = {}) =>
    filing({ ...base, filing_uuid: uuid, filing_type: type, filing_period: period, income, ...extra });

  it("pa_amend does not rule it out with no amendment, and ignores other years, periods and the filing itself", async () => {
    const lead = leadOf("peer_anomaly", { filing_uuid: "L", measure: "income", measure_value: "100" }, [q("L", "Q1", "first_quarter", "100")]);
    const ctx = { filings: [
      q("L", "Q1", "first_quarter", "100"),
      q("A", "2A", "second_quarter", "5"),
      q("B", "1A", "first_quarter", "5", { filing_year: "2025" }),
      q("C", "1A", "first_quarter", "5", { client_id: "C2" }),
    ] };
    expect((await run(lead, "pa_amend", ctx)).state).toBe("does_not_rule_it_out");
  });

  it("pa_amend accepts MA, YA and a trailing Y, and not RA", async () => {
    const mk = (t: string) => leadOf("peer_anomaly", { filing_uuid: "L", measure: "income", measure_value: "1" }, [q("L", "MM", "mid_year", "1")]) && { filings: [q("L", "MM", "mid_year", "1"), q("A", t, "mid_year", "1")] };
    const lead = leadOf("peer_anomaly", { filing_uuid: "L", measure: "income", measure_value: "1" }, [q("L", "MM", "mid_year", "1")]);
    for (const t of ["MA", "YA", "1AY", "4A"]) expect((await run(lead, "pa_amend", mk(t))).state).toBe("rules_it_out");
    expect((await run(lead, "pa_amend", mk("RA"))).state).toBe("does_not_rule_it_out");
  });

  describe("pa_ytd", () => {
    // Earlier quarters 10000 and 20000: S = 30000, M = 15000, so S + M = 45000.
    const earlier = [q("E1", "Q1", "first_quarter", "10000"), q("E2", "Q2", "second_quarter", "20000")];
    const at = (value: string) => {
      const filings = [...earlier, q("L", "Q3", "third_quarter", value)];
      return { lead: leadOf("peer_anomaly", { filing_uuid: "L", measure: "income", measure_value: value }, filings), ctx: { filings } };
    };
    it("rules it out when the amount equals S + M, naming both numbers", async () => {
      const { lead, ctx } = at("45000");
      const o = await run(lead, "pa_ytd", ctx);
      expect(o.state).toBe("rules_it_out");
      expect(o.resultText).toContain("45,000");
      expect(o.evidenceRefs).toEqual(expect.arrayContaining(["lda:L", "lda:E1", "lda:E2"]));
    });
    it("is inclusive at exactly 1 percent and not beyond it", async () => {
      expect((await run(at("45450").lead, "pa_ytd", at("45450").ctx)).state).toBe("rules_it_out");
      expect((await run(at("44550").lead, "pa_ytd", at("44550").ctx)).state).toBe("rules_it_out");
      expect((await run(at("45451").lead, "pa_ytd", at("45451").ctx)).state).toBe("does_not_rule_it_out");
      expect((await run(at("44549").lead, "pa_ytd", at("44549").ctx)).state).toBe("does_not_rule_it_out");
    });
    it("uses only earlier periods of the same pair and year, and skips amendments", async () => {
      const filings = [
        ...earlier,
        q("X1", "Q4", "fourth_quarter", "999999"), // later period
        q("X2", "Q1", "first_quarter", "999999", { client_id: "C2" }), // other pair
        q("X3", "Q1", "first_quarter", "999999", { filing_year: "2025" }), // other year
        q("X4", "1A", "first_quarter", "999999"), // amendment
        q("L", "Q3", "third_quarter", "45000"),
      ];
      const lead = leadOf("peer_anomaly", { filing_uuid: "L", measure: "income", measure_value: "45000" }, filings);
      expect((await run(lead, "pa_ytd", { filings })).state).toBe("rules_it_out");
    });
    it("period order: a year-end lead counts an earlier mid-year report, and a mid-year lead ignores a year-end one", async () => {
      const yy = [q("M1", "MM", "mid_year", "1000"), q("L", "YY", "year_end", "2000")];
      const yyLead = leadOf("peer_anomaly", { filing_uuid: "L", measure: "income", measure_value: "2000" }, yy);
      const a = await run(yyLead, "pa_ytd", { filings: yy });
      expect(a.state).toBe("rules_it_out"); // 1000 + median 1000
      expect(a.evidenceRefs).toContain("lda:M1");
      const mm = [q("L", "MM", "mid_year", "1000"), q("Y1", "YY", "year_end", "2000")];
      const mmLead = leadOf("peer_anomaly", { filing_uuid: "L", measure: "income", measure_value: "1000" }, mm);
      const b = await run(mmLead, "pa_ytd", { filings: mm });
      expect(b.resultText).toBe("No earlier report this year to compare with.");
      expect(b.evidenceRefs).not.toContain("lda:Y1");
    });
    it("reads expenses when the measure is expenses", async () => {
      const e = (u: string, t: string, p: string, v: string) => filing({ ...base, filing_uuid: u, filing_type: t, filing_period: p, expenses: v });
      const filings = [e("E1", "Q1", "first_quarter", "100"), e("L", "Q2", "second_quarter", "200")];
      const lead = leadOf("peer_anomaly", { filing_uuid: "L", measure: "expenses", measure_value: "200" }, filings);
      expect((await run(lead, "pa_ytd", { filings })).state).toBe("rules_it_out"); // 100 + median 100
    });
    it("with no earlier report says so and does not rule it out", async () => {
      const filings = [q("L", "Q1", "first_quarter", "5000")];
      const lead = leadOf("peer_anomaly", { filing_uuid: "L", measure: "income", measure_value: "5000" }, filings);
      const o = await run(lead, "pa_ytd", { filings });
      expect(o).toMatchObject({ state: "does_not_rule_it_out", resultText: "No earlier report this year to compare with." });
    });
    it("a row without measure_value is could_not_check naming the field (rule 5)", async () => {
      const filings = [q("L", "Q3", "third_quarter", "1")];
      const lead = leadOf("peer_anomaly", { filing_uuid: "L", measure: "income" }, filings);
      const o = await run(lead, "pa_ytd", { filings });
      expect(o.state).toBe("could_not_check");
      expect(o.resultText).toContain("measure_value");
    });
  });

  it("pa_merge shows the registrant ids and names across the filer's filings and waits for a person", async () => {
    const filings = [
      filing({ filing_uuid: "L", registrant_id: "R1", registrant_name: "ACME LAW LLP", client_id: "C1" }),
      filing({ filing_uuid: "M", registrant_id: "R2", registrant_name: "ACME LAW LLP", client_id: "C9" }),
      filing({ filing_uuid: "N", registrant_id: "R3", registrant_name: "OTHER FIRM", client_id: "C9" }),
    ];
    const lead = leadOf("peer_anomaly", { filing_uuid: "L", measure: "income", measure_value: "1" }, filings);
    const o = await run(lead, "pa_merge", { filings });
    expect(o.state).toBe("needs_you");
    expect(o.resultText).toContain("R1");
    expect(o.resultText).toContain("R2");
    expect(o.resultText).not.toContain("R3");
  });

  it("a code check whose filings are the only table never needs activities", async () => {
    const filings = [q("L", "Q1", "first_quarter", "1")];
    const lead = leadOf("peer_anomaly", { filing_uuid: "L", measure: "income", measure_value: "1" }, filings);
    expect((await run(lead, "pa_amend", { filings })).state).not.toBe("could_not_check");
    void activity;
  });
});
