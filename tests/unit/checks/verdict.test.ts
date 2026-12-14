import { describe, expect, it } from "vitest";
import { verdict } from "@/lib/checks/verdict";
import type { CheckDef, CheckOutcome, CheckState } from "@/lib/checks/types";

const def = (id: string): CheckDef => ({ id, question: id, settledBy: "code", run: async () => out("not_run") });
const out = (state: CheckState, text: string = state): CheckOutcome => ({ state, resultText: text, evidenceRefs: [`lda:${text}`] });
const defs = [def("a"), def("b"), def("c")];
const m = (o: Record<string, CheckOutcome>) => new Map(Object.entries(o));

describe("verdict", () => {
  it("one rules_it_out among not_run drops the lead with that check's reason", () => {
    const v = verdict(m({ b: out("rules_it_out", "why-b") }), defs);
    expect(v.status).toBe("dropped");
    expect(v.droppedBy).toEqual({ checkId: "b", resultText: "why-b", evidenceRefs: ["lda:why-b"] });
  });
  it("all answered and none rules it out holds, with no droppedBy", () => {
    const v = verdict(m({ a: out("does_not_rule_it_out"), b: out("does_not_rule_it_out"), c: out("does_not_rule_it_out") }), defs);
    expect(v.status).toBe("holds");
    expect(v.droppedBy).toBeUndefined();
  });
  it("one needs_you with the rest answered stays open", () => {
    const v = verdict(m({ a: out("does_not_rule_it_out"), b: out("needs_you"), c: out("does_not_rule_it_out") }), defs);
    expect(v.status).toBe("open");
  });
  it("could_not_check stays open", () => {
    expect(verdict(m({ a: out("does_not_rule_it_out"), b: out("could_not_check"), c: out("does_not_rule_it_out") }), defs).status).toBe("open");
  });
  it("a missing outcome counts as not run, so the lead stays open", () => {
    expect(verdict(m({ a: out("does_not_rule_it_out") }), defs).status).toBe("open");
    expect(verdict(new Map(), defs).status).toBe("open");
  });
  it("rules_it_out wins even when other checks are unanswered or could not run", () => {
    expect(verdict(m({ a: out("could_not_check"), c: out("rules_it_out", "why-c") }), defs).droppedBy?.checkId).toBe("c");
  });
  it("with several rules_it_out the first in definition order is the reason", () => {
    expect(verdict(m({ c: out("rules_it_out"), b: out("rules_it_out") }), defs).droppedBy?.checkId).toBe("b");
  });
});
