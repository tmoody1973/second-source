import { pyStrip } from "@/lib/hunts/common";
import { filingMissing, leadFiling, missingField, outcome, ref, rowField, typeOf } from "./shared";
import type { CheckDef } from "./types";

const LINE = 20;
export const FARA_NOTE = "This must be confirmed by legal research before it is stated.";

export const fpLine: CheckDef = {
  id: "fp_line",
  question: "Is the foreign holding below 20 percent?",
  settledBy: "code",
  async run(lead) {
    const raw = rowField(lead, "ownership_percentage");
    if (raw === undefined) return missingField("ownership_percentage");
    const who = rowField(lead, "foreign_entity") || "the foreign entity";
    const refs = lead.evidenceRefs;
    // Plain decimals only: no hex, exponent, sign, percent sign or thousands separator.
    const clean = pyStrip(raw);
    const pct = /^\d+(\.\d+)?$/.test(clean) ? Number(clean) : NaN;
    if (!Number.isFinite(pct)) return outcome("needs_you", `The filing gives no readable ownership percentage next to ${who} (${raw === "" ? "blank" : raw}).`, refs);
    return pct < LINE
      ? outcome("rules_it_out", `The filing lists ${who} at ${pct} percent, below the ${LINE} percent line.`, refs)
      : outcome("does_not_rule_it_out", `The filing lists ${who} at ${pct} percent, at or above the ${LINE} percent line.`, refs);
  },
};

export const fpFara: CheckDef = {
  id: "fp_fara",
  question: "Is the registrant exempt from FARA because it registered under the lobbying law?",
  settledBy: "person",
  async run(lead, ctx) {
    const f = leadFiling(lead, ctx);
    if (!f) return filingMissing(lead);
    const regs = ctx.filings.filter((g) => g.registrant_id === f.registrant_id && g.client_id === f.client_id && typeOf(g) === "RR");
    const shown = regs.length === 0
      ? "No registration filing with this client is among the loaded filings."
      : `${regs.length} registration filing${regs.length === 1 ? "" : "s"} with this client on file, posted ${regs.map((g) => g.dt_posted || "date not given").join(", ")}.`;
    return outcome(
      "needs_you",
      `Registrant ${f.registrant_name} (id ${f.registrant_id}): ${shown} ${FARA_NOTE}`,
      [ref(f.filing_uuid), ...regs.map((g) => ref(g.filing_uuid))],
    );
  },
};

export const FOREIGN_PRINCIPAL_CHECKS: readonly CheckDef[] = [fpLine, fpFara];
