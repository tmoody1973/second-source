import { describe, expect, it } from "vitest";
import { checksFor } from "@/lib/checks";
import type { CheckContext, Lead } from "@/lib/checks/types";
import { filing, leadOf } from "./fixture";

const run = (lead: Lead, id: string, ctx: CheckContext) => {
  const d = checksFor("slip").find((c) => c.id === id);
  if (!d) throw new Error(id);
  return d.run(lead, ctx);
};
const f = (uuid: string, reg: string, over: Record<string, string> = {}) =>
  filing({ filing_uuid: uuid, registrant_id: reg, registrant_name: `REG ${reg}`, filing_year: "2026", dt_posted: `2026-0${uuid.length}-01`, ...over });
const rare = { filing_uuid: "L", kind: "rare_field:foreign_entities", detail: "FANUC CORPORATION", norm: "foreign_entities empty on 34 of 36 filings" };

describe("slip checks", () => {
  it("lists sl_counsel (person) and sl_boiler (code)", () => {
    expect(checksFor("slip").map((c) => [c.id, c.settledBy])).toEqual([["sl_counsel", "person"], ["sl_boiler", "code"]]);
    expect(checksFor("slip")[0].question).toBe("Did the filer change counsel or software?");
    expect(checksFor("slip")[1].question).toBe("Is the named office boilerplate elsewhere?");
  });

  it("sl_boiler rules it out when the value appears on filings of 3 other registrants", async () => {
    const filings = [
      f("L", "R1", { foreign_entities: "FANUC CORPORATION" }),
      f("A", "R2", { foreign_entities: "FANUC CORPORATION" }),
      f("B", "R3", { foreign_entities: "FANUC CORPORATION" }),
      f("C", "R4", { foreign_entities: "FANUC CORPORATION" }),
    ];
    const o = await run(leadOf("slip", rare, filings), "sl_boiler", { filings });
    expect(o.state).toBe("rules_it_out");
    expect(o.evidenceRefs).toEqual(expect.arrayContaining(["lda:L", "lda:A"]));
  });
  it("sl_boiler counts registrants, not filings, and not the filer itself", async () => {
    const filings = [
      f("L", "R1", { foreign_entities: "FANUC CORPORATION" }),
      f("M", "R1", { foreign_entities: "FANUC CORPORATION" }),
      f("A", "R2", { foreign_entities: "FANUC CORPORATION" }),
      f("B", "R2", { foreign_entities: "FANUC CORPORATION" }),
      f("C", "R3", { foreign_entities: "FANUC CORPORATION" }),
      f("D", "R4", { foreign_entities: "SOMETHING ELSE" }),
    ];
    expect((await run(leadOf("slip", rare, filings), "sl_boiler", { filings })).state).toBe("does_not_rule_it_out");
  });
  it("sl_boiler on a slip that is not a rare field says there is nothing to compare", async () => {
    const filings = [f("L", "R1")];
    for (const kind of ["long_description", "amendment_pair"]) {
      const o = await run(leadOf("slip", { filing_uuid: "L", kind }, filings), "sl_boiler", { filings });
      expect(o).toMatchObject({ state: "does_not_rule_it_out", resultText: "This slip is not a rare field, so there is nothing to compare." });
    }
  });
  it("sl_boiler with no kind on the row, or a field the filings lack, is could_not_check", async () => {
    const filings = [f("L", "R1")];
    const noKind = await run(leadOf("slip", { filing_uuid: "L" }, filings), "sl_boiler", { filings });
    expect(noKind.state).toBe("could_not_check");
    expect(noKind.resultText).toContain("kind");
    const noField = await run(leadOf("slip", { ...rare, kind: "rare_field:nonexistent" }, filings), "sl_boiler", { filings });
    expect(noField.state).toBe("could_not_check");
    expect(noField.resultText).toContain("nonexistent");
  });

  it("sl_counsel shows the filer's filings around the slip with the people named, and waits for a person", async () => {
    const filings = [
      f("L", "R1", { lobbyists: "ANN ONE", filing_type: "Q2" }),
      f("M", "R1", { lobbyists: "BOB TWO", filing_type: "Q1" }),
      f("N", "R9", { lobbyists: "CAL THREE" }),
    ];
    const o = await run(leadOf("slip", rare, filings), "sl_counsel", { filings });
    expect(o.state).toBe("needs_you");
    expect(o.resultText).toContain("BOB TWO");
    expect(o.resultText).not.toContain("CAL THREE");
    expect(o.evidenceRefs).toEqual(expect.arrayContaining(["lda:L", "lda:M"]));
  });
});
