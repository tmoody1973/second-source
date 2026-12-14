import { tokens } from "@/lib/hunts/common";
import type { FilingRow } from "@/lib/hunts/parse";
import { filingMissing, leadFiling, outcome, ref, samePair, typeOf } from "./shared";
import type { CheckDef } from "./types";

const FILLER = new Set(["inc", "llc", "corp", "corporation", "co", "company", "ltd", "lp", "llp", "plc", "the", "of", "and"]);
const core = (name: string): Set<string> => new Set(tokens(name).filter((t) => !FILLER.has(t)));

/** A near match, never a merge: the same words, or one name's words all inside the other's (two or more). */
function similar(a: Set<string>, b: Set<string>): boolean {
  if (a.size === 0 || b.size === 0) return false;
  const inter = [...a].filter((t) => b.has(t)).length;
  const small = Math.min(a.size, b.size);
  return (small >= 2 && inter === small) || inter / (a.size + b.size - inter) >= 0.6;
}

export const owAlias: CheckDef = {
  id: "ow_alias",
  question: "Does the client file under another name?",
  settledBy: "person",
  async run(lead, ctx) {
    const f = leadFiling(lead, ctx);
    if (!f) return filingMissing(lead);
    const mine = core(f.client_name);
    const near = new Map<string, FilingRow>();
    for (const g of ctx.filings) {
      if (g.client_id !== "" && g.client_id !== f.client_id && !near.has(g.client_id) && similar(mine, core(g.client_name))) near.set(g.client_id, g);
    }
    const found = [...near].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).slice(0, 10);
    const text = found.length === 0
      ? "No other client ids with a similar name are among the loaded filings."
      : `Other client ids with similar names, shown as near matches only and not merged: ${found.map(([id, g]) => `${id} (${g.client_name})`).join("; ")}.`;
    return outcome("needs_you", text, [ref(f.filing_uuid), ...found.map(([, g]) => ref(g.filing_uuid))]);
  },
};

export const owSpan: CheckDef = {
  id: "ow_span",
  question: "Does the engagement span a registration and a termination?",
  settledBy: "code",
  async run(lead, ctx) {
    const f = leadFiling(lead, ctx);
    if (!f) return filingMissing(lead);
    const pair = ctx.filings.filter((g) => samePair(g, f));
    const reg = pair.find((g) => typeOf(g) === "RR");
    const term = pair.find((g) => /termination/i.test(g.filing_type_display));
    if (reg && term) {
      return outcome(
        "rules_it_out",
        `A registration (posted ${reg.dt_posted || "date not given"}) and a termination (posted ${term.dt_posted || "date not given"}) are both on file under this registrant and client.`,
        [ref(reg.filing_uuid), ref(term.filing_uuid), ref(f.filing_uuid)],
      );
    }
    return outcome(
      "does_not_rule_it_out",
      `This registrant and client have ${reg ? "a registration" : "no registration"} and ${term ? "a termination" : "no termination"} among the loaded filings.`,
      [ref(f.filing_uuid)],
    );
  },
};

export const ONE_SHOT_WHALE_CHECKS: readonly CheckDef[] = [owAlias, owSpan];
