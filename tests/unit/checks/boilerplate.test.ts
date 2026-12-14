import { describe, expect, it } from "vitest";
import { checksFor } from "@/lib/checks";
import { filing, leadOf } from "./fixture";

const row = {
  description: "Issues related to artificial intelligence.", kind: "herd", n_filings: "74", n_registrants: "22", n_clients: "32",
  filing_uuid: "L", example_filing_uuids: "L; M",
};

describe("boilerplate checks", () => {
  it("bp_form is a person check that shows the phrase and how many registrants use it", async () => {
    const [d, ...rest] = checksFor("boilerplate");
    expect(rest).toEqual([]);
    expect([d.id, d.settledBy, d.question]).toEqual(["bp_form", "person", "Is the phrase the form's own suggested wording?"]);
    const filings = [filing({ filing_uuid: "L", registrant_id: "R1" })];
    const o = await d.run(leadOf("boilerplate", row, filings), { filings });
    expect(o.state).toBe("needs_you");
    expect(o.resultText).toContain("Issues related to artificial intelligence.");
    expect(o.resultText).toContain("22 registrants");
    expect(o.evidenceRefs).toEqual(expect.arrayContaining(["lda:L", "lda:M"]));
  });
  it("a row with no description is could_not_check naming the field", async () => {
    const filings = [filing({ filing_uuid: "L", registrant_id: "R1" })];
    const o = await checksFor("boilerplate")[0].run(leadOf("boilerplate", { filing_uuid: "L" }, filings), { filings });
    expect(o.state).toBe("could_not_check");
    expect(o.resultText).toContain("description");
  });
});
