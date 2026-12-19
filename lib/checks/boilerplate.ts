import { filingMissing, leadFiling, missingField, outcome, ref, rowField } from "./shared";
import type { CheckDef } from "./types";

export const bpForm: CheckDef = {
  id: "bp_form",
  question: "Is the phrase the form's own suggested wording?",
  settledBy: "person",
  async run(lead, ctx) {
    const phrase = rowField(lead, "description");
    if (phrase === undefined || phrase === "") return missingField("description");
    const f = leadFiling(lead, ctx);
    if (!f) return filingMissing(lead);
    const regs = rowField(lead, "n_registrants") ?? "an unknown number of";
    const filings = rowField(lead, "n_filings") ?? "an unknown number of";
    const examples = (rowField(lead, "example_filing_uuids") ?? "").split(";").map((s) => s.trim()).filter(Boolean).slice(0, 10);
    return outcome(
      "needs_you",
      `The phrase "${phrase}" appears in ${filings} filings from ${regs} registrants. Compare it with the wording the form itself suggests.`,
      [...new Set([f.filing_uuid, ...examples])].map(ref),
    );
  },
};

export const BOILERPLATE_CHECKS: readonly CheckDef[] = [bpForm];
