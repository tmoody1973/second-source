import { describe, expect, it } from "vitest";
import { checksFor, withPersonAnswer } from "@/lib/checks";
import type { CheckOutcome } from "@/lib/checks/types";
import { PLAIN_NAMES } from "@/lib/leads/headline";
import type { PatternId } from "@/lib/hunts";
import { activity, BANNED, filing, leadOf } from "./fixture";

const PATTERNS = Object.keys(PLAIN_NAMES) as PatternId[];

// Neutral values on purpose: the test is about the wording the code adds, not about names in records.
const base = { registrant_id: "R1", registrant_name: "REG ONE", client_id: "C1", client_name: "CLIENT ONE", filing_year: "2026" };
const filings = [
  filing({ ...base, filing_uuid: "L", filing_type: "Q3", filing_period: "third_quarter", income: "100", lobbyists: "ANN ONE", foreign_entities: "X" }),
  filing({ ...base, filing_uuid: "E", filing_type: "Q1", filing_period: "first_quarter", income: "50" }),
  filing({ ...base, filing_uuid: "A", filing_type: "3A", filing_period: "third_quarter", income: "10", dt_posted: "2026-10-01" }),
  filing({ ...base, filing_uuid: "R", filing_type: "RR", filing_type_display: "Registration" }),
  filing({ ...base, filing_uuid: "T", filing_type: "3T", filing_type_display: "3rd Quarter - Termination" }),
  filing({ ...base, filing_uuid: "S", client_id: "C2", client_name: "CLIENT ONE LLC" }),
];
const acts = [activity({ filing_uuid: "L", lobbyist_id: "9", lobbyist_first_name: "ANN", lobbyist_last_name: "ONE" })];
const rows: Record<PatternId, Record<string, string>[]> = {
  peer_anomaly: [{ measure: "income", measure_value: "100", group_median: "10", ratio_to_median: "10", group_n: "6", segment: "Q3", filing_period: "third_quarter", filing_year: "2026", direction: "high" }, { measure: "expenses" }],
  one_shot_whale: [{ group_count: "1", group_sum: "5000000", sum_percentile_rank: "99.0", measure: "income", measure_value: "5000000", filing_period: "third_quarter", filing_year: "2026" }],
  boilerplate: [{ description: "Same words.", kind: "herd", n_filings: "9", n_registrants: "4", n_clients: "5", example_filing_uuids: "E" }],
  slip: [
    { kind: "rare_field:foreign_entities", detail: "X", norm: "foreign_entities empty on 3 of 9 filings" },
    { kind: "long_description", detail: "400 chars: text", norm: "median description 80 chars over 9 activity rows" },
    { kind: "amendment_pair", paired_filing_uuid: "E", detail: "income 50 -> 10", norm: "3A amends Q3" },
  ],
  revolving_door: [{ lobbyist: "ANN ONE", covered_position: "Aide, Rep. X (2010-2012)", government_entity: "HOUSE OF REPRESENTATIVES", match_kind: "chamber" }, { lobbyist: "ANN ONE", covered_position: "Aide (2010-present)", government_entity: "SENATE", match_kind: "body_named" }],
  foreign_principal: [{ foreign_entity: "X LTD", ownership_percentage: "5.00", country: "JP", contribution: "0.00" }, { foreign_entity: "X LTD", ownership_percentage: "55", country: "JP" }, { foreign_entity: "X LTD", ownership_percentage: "" }],
};

describe("wording (rule 4): records and dates only", () => {
  it("the six plain names are the COMPONENTS.md names", () => {
    expect(PLAIN_NAMES).toEqual({
      peer_anomaly: "Spending far outside this filer's normal",
      one_shot_whale: "One-time top-tier client",
      boilerplate: "Copy-and-paste filings",
      slip: "The filing that breaks the pattern",
      revolving_door: "Former official now lobbying",
      foreign_principal: "Foreign entity listed on a client's filing",
    });
  });
  it("the ban list catches each banned word and not 'Former' or 'information'", () => {
    for (const w of ["improper", "illegal", "corrupt", "bribe", "influence peddling", "for", "against", "motive", "intent", "wrongdoing", "suspicious"]) {
      expect(BANNED.test(`a ${w.toUpperCase()} b`), w).toBe(true);
    }
    expect(BANNED.test("Former official information formal")).toBe(false);
  });
  it("no check question and no plain name uses a banned word", () => {
    for (const p of PATTERNS) {
      expect(BANNED.test(PLAIN_NAMES[p]), PLAIN_NAMES[p]).toBe(false);
      for (const d of checksFor(p)) expect(BANNED.test(d.question), d.question).toBe(false);
    }
  });
  it("no headline and no check result text, with or without a person's answer, uses a banned word", async () => {
    const texts: string[] = [];
    for (const p of PATTERNS) {
      for (const r of rows[p]) {
        const lead = leadOf(p, { filing_uuid: "L", ...r }, filings, acts);
        texts.push(lead.headline);
        for (const d of checksFor(p)) {
          for (const ctx of [{ filings, activities: acts }, { filings }, { filings: [] as typeof filings }]) {
            let o: CheckOutcome;
            try { o = await d.run(lead, ctx); } catch { continue; }
            texts.push(o.resultText);
            if (d.settledBy === "person") for (const a of ["rules_it_out", "does_not_rule_it_out"] as const) texts.push(withPersonAnswer(o, a).resultText);
          }
        }
      }
    }
    expect(texts.length).toBeGreaterThan(40);
    for (const t of texts) expect(BANNED.test(t), t).toBe(false);
  });
});
