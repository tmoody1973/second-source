// Task 12, fix round 1 (controller ruling, rules 4 and 5): a filing missing from the records read is not a fact about what an
// organization did. The first answer's prompt says the panel states only what the records read show, with dates.
import { describe, expect, it } from "vitest";
import { promptFor } from "@/lib/openui/prompts";

const RULE = 'Say only what the records read show, with dates: "no filing in these records names the bill before <the date the records show>", never what an organization did not do, such as "it did not start lobbying this year".';

describe("the first answer's absence rule", () => {
  it("is in the first-answer prompt for every person, right after the shared panel rules", () => {
    for (const p of ["everyone", "reporter", "broadcast"] as const) {
      const text = promptFor("first_answer", p);
      expect(text).toContain(RULE);
      expect(text.indexOf(RULE)).toBeGreaterThan(text.indexOf("write CouldNotCheck, never NoRecords."));
    }
  });

  // Final review Minor (rule 8): a real-looking date in the example could be copied onto an unrelated question.
  it("holds no hard-coded date, in any prompt", () => {
    for (const k of ["first_answer", "panel", "tap_map"] as const) for (const p of ["everyone", "reporter", "broadcast"] as const) expect(promptFor(k, p)).not.toMatch(/April 2026/);
  });

  it("is not added to the panel or tap prompts", () => {
    for (const p of ["everyone", "reporter", "broadcast"] as const) {
      expect(promptFor("panel", p)).not.toContain(RULE);
      expect(promptFor("tap_map", p)).not.toContain(RULE);
    }
  });
});
