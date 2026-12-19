import { beforeAll, describe, expect, it } from "vitest";
import { checksFor } from "@/lib/checks";
import type { CheckContext, Lead } from "@/lib/checks/types";
import { activity, filing, huntRows, leadOf, type Fixture } from "./fixture";

const run = (lead: Lead, id: string, ctx: CheckContext) => {
  const d = checksFor("revolving_door").find((c) => c.id === id);
  if (!d) throw new Error(id);
  return d.run(lead, ctx);
};
const CHAMBER_Q3 = "3754d07c-7ecc-4531-85c0-e4c3de7642a6";
let fx: Fixture;
let burks: Lead;
beforeAll(async () => {
  const h = await huntRows(["revolving_door"]);
  fx = h.fx;
  const row = h.rows.find((r) => r.filingUuid === CHAMBER_Q3 && r.row.lobbyist === "JONATHAN BURKS");
  if (!row) throw new Error("Burks row missing");
  burks = leadOf("revolving_door", row.row as Record<string, string>, fx.filings, fx.activities);
}, 120_000);

describe("revolving_door checks", () => {
  it("lists rd_identity, rd_window (code) and rd_permitted (person)", () => {
    expect(checksFor("revolving_door").map((c) => [c.id, c.settledBy])).toEqual([
      ["rd_identity", "code"], ["rd_window", "code"], ["rd_permitted", "person"],
    ]);
    expect(checksFor("revolving_door")[1].question).toBe("Did the listed post end before any cooling-off window?");
  });

  // The brief says Burks' posts end in 2015; the filing text runs to 2016-2019 (controller ruling: the data wins).
  it("rd_window on JONATHAN BURKS names the latest year, 2019, and the filing year, 2026", async () => {
    const o = await run(burks, "rd_window", fx);
    expect(o.state).toBe("rules_it_out");
    expect(o.resultText).toContain("2019");
    expect(o.resultText).toContain("2026");
    expect(o.evidenceRefs).toContain(`lda:${CHAMBER_Q3}`);
  });

  const w = (cp: string, year = "2026") => {
    const filings = [filing({ filing_uuid: "L", filing_year: year, registrant_id: "R1" })];
    return { lead: leadOf("revolving_door", { filing_uuid: "L", lobbyist: "A B", covered_position: cp }, filings), ctx: { filings } };
  };
  it("rd_window boundary: filing_year - E - 1 >= 2", async () => {
    for (const [cp, state] of [
      ["Aide, Rep. X (2020-2023)", "rules_it_out"],
      ["Aide, Rep. X (2020-2024)", "does_not_rule_it_out"],
      ["Aide, Rep. X, Mar. 2023-Jul. 2025", "does_not_rule_it_out"],
      ["Aide, Rep. X (2010)", "rules_it_out"],
    ] as const) {
      const { lead, ctx } = w(cp);
      expect((await run(lead, "rd_window", ctx)).state, cp).toBe(state);
    }
  });
  it("rd_window needs you when the text has no year, says present or current, or is empty", async () => {
    for (const cp of ["Chief of Staff, Rep. Smith", "Aide, Rep. X (2010-present)", "Aide, Rep. X, 2012 to Current", "Aide 2012-PRESENT", ""]) {
      const { lead, ctx } = w(cp);
      expect((await run(lead, "rd_window", ctx)).state, cp).toBe("needs_you");
    }
  });
  it("rd_window with the covered_position field absent is could_not_check naming it", async () => {
    const filings = [filing({ filing_uuid: "L", filing_year: "2026", registrant_id: "R1" })];
    const o = await run(leadOf("revolving_door", { filing_uuid: "L", lobbyist: "A B" }, filings), "rd_window", { filings });
    expect(o.state).toBe("could_not_check");
    expect(o.resultText).toContain("covered_position");
  });

  it("rd_identity on Burks does not rule it out and names id 155570", async () => {
    const o = await run(burks, "rd_identity", fx);
    expect(o.state).toBe("does_not_rule_it_out");
    expect(o.resultText).toContain("155570");
  });
  it("rd_identity needs you when the name carries two ids, or none is found", async () => {
    const filings = [filing({ filing_uuid: "L", registrant_id: "R1" })];
    const act = (id: string) => activity({ filing_uuid: "L", lobbyist_id: id, lobbyist_first_name: "A", lobbyist_last_name: "B" });
    const lead = leadOf("revolving_door", { filing_uuid: "L", lobbyist: "A B" }, filings, [act("1")]);
    expect((await run(lead, "rd_identity", { filings, activities: [act("1"), act("2")] })).state).toBe("needs_you");
    expect((await run(lead, "rd_identity", { filings, activities: [] })).state).toBe("needs_you");
  });
  it("rd_identity without the activities table is could_not_check naming it (R4)", async () => {
    const o = await run(burks, "rd_identity", { filings: fx.filings });
    expect(o.state).toBe("could_not_check");
    expect(o.resultText).toContain("activities");
  });

  it("rd_permitted shows the covered-position text and the filing, and waits for a person", async () => {
    const o = await run(burks, "rd_permitted", fx);
    expect(o.state).toBe("needs_you");
    expect(o.resultText).toContain("Chief of Staff, Speaker of the House (2016-2019)");
    expect(o.evidenceRefs).toContain(`lda:${CHAMBER_Q3}`);
  });
});
