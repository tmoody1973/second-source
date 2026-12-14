import { pyHead, pyStrip, text } from "@/lib/hunts/common";
import { couldNot, filingMissing, leadFiling, missingField, outcome, ref, rowField } from "./shared";
import type { CheckDef } from "./types";

const RARE = "rare_field:";
const NEIGHBOURS = 3;

export const slCounsel: CheckDef = {
  id: "sl_counsel",
  question: "Did the filer change counsel or software?",
  settledBy: "person",
  async run(lead, ctx) {
    const f = leadFiling(lead, ctx);
    if (!f) return filingMissing(lead);
    const theirs = ctx.filings
      .filter((g) => g.registrant_id === f.registrant_id)
      .sort((a, b) => (a.dt_posted === b.dt_posted ? (a.filing_uuid < b.filing_uuid ? -1 : 1) : a.dt_posted < b.dt_posted ? -1 : 1));
    const i = theirs.findIndex((g) => g.filing_uuid === f.filing_uuid);
    const near = theirs.slice(Math.max(0, i - NEIGHBOURS), i + NEIGHBOURS + 1);
    const lines = near.map((g) => `${g.filing_uuid === f.filing_uuid ? "THIS FILING " : ""}${g.filing_uuid} (${g.filing_type}, ${g.filing_year} ${g.filing_period}, posted ${g.dt_posted || "date not given"}; people named: ${g.lobbyists || "none"})`);
    return outcome(
      "needs_you",
      `This filer's filings around the slip, in posting order. The records carry no signer field, so the people each filing names are shown instead. ${lines.join(" | ")}`,
      near.map((g) => ref(g.filing_uuid)),
    );
  },
};

export const slBoiler: CheckDef = {
  id: "sl_boiler",
  question: "Is the named office boilerplate elsewhere?",
  settledBy: "code",
  async run(lead, ctx) {
    const kind = rowField(lead, "kind");
    if (kind === undefined || kind === "") return missingField("kind");
    if (!kind.startsWith(RARE)) return outcome("does_not_rule_it_out", "This slip is not a rare field, so there is nothing to compare.");
    const field = kind.slice(RARE.length);
    const value = rowField(lead, "detail");
    if (value === undefined || pyStrip(value) === "") return missingField("detail");
    if (ctx.filings.length === 0 || !ctx.filings.some((g) => field in g)) return couldNot(`the loaded filings have no ${field} column`);
    const f = leadFiling(lead, ctx);
    if (!f) return filingMissing(lead);
    const others = new Map<string, string>();
    for (const g of ctx.filings) {
      const reg = g.registrant_id || g.registrant_name;
      if (reg !== (f.registrant_id || f.registrant_name) && !others.has(reg) && pyHead(text((g as Record<string, unknown>)[field]), 200) === value) others.set(reg, g.filing_uuid);
    }
    const refs = [ref(f.filing_uuid), ...[...others.values()].slice(0, 5).map(ref)];
    return others.size >= 3
      ? outcome("rules_it_out", `The same ${field} value appears in filings of ${others.size} other registrants, so it is wording many filers use.`, refs)
      : outcome("does_not_rule_it_out", `The same ${field} value appears in filings of ${others.size} other registrants, fewer than the 3 needed to call it common.`, refs);
  },
};

export const SLIP_CHECKS: readonly CheckDef[] = [slCounsel, slBoiler];
