import { median } from "@/lib/hunts/common";
import type { FilingRow } from "@/lib/hunts/parse";
import {
  amount, couldNot, filingMissing, isAmendment, leadFiling, leadFilingUuid, missingField, money, outcome, ref, rowField, samePair,
} from "./shared";
import type { CheckDef, CheckOutcome, Lead } from "./types";

// Reports within a year, earliest first. Mid-year comes before year-end.
const PERIOD_RANK: Readonly<Record<string, number>> = {
  first_quarter: 1, second_quarter: 2, third_quarter: 3, fourth_quarter: 4, mid_year: 2, year_end: 4,
};

function measureOf(lead: Lead): "income" | "expenses" | CheckOutcome {
  const m = rowField(lead, "measure");
  if (m === undefined || m === "") return missingField("measure");
  return m === "income" || m === "expenses" ? m : couldNot(`the measure ${m} is neither income nor expenses`);
}

export const paYtd: CheckDef = {
  id: "pa_ytd",
  question: "Is this a year-to-date total rather than one quarter's figure?",
  settledBy: "code",
  async run(lead, ctx) {
    const measure = measureOf(lead);
    if (typeof measure !== "string") return measure;
    const raw = rowField(lead, "measure_value");
    if (raw === undefined || raw === "") return missingField("measure_value");
    const value = Number(raw);
    if (!Number.isFinite(value)) return couldNot(`measure_value ${raw} is not a number`);
    const f = leadFiling(lead, ctx);
    if (!f) return filingMissing(lead);
    const rank = PERIOD_RANK[f.filing_period];
    if (rank === undefined) return couldNot(`the filing period ${f.filing_period || "(blank)"} has no place in the year's order`);

    const earlier = ctx.filings.filter(
      (g) => samePair(g, f) && g.filing_year === f.filing_year && !isAmendment(g) && (PERIOD_RANK[g.filing_period] ?? Infinity) < rank,
    );
    const amounts = earlier.flatMap((g) => { const a = amount(g, measure); return a === null ? [] : [{ g, a }]; });
    if (amounts.length === 0) return outcome("does_not_rule_it_out", "No earlier report this year to compare with.");

    const s = amounts.reduce((t, x) => t + x.a, 0);
    const m = median(amounts.map((x) => x.a));
    const expected = s + m;
    const refs = [ref(leadFilingUuid(lead)), ...amounts.map((x) => ref(x.g.filing_uuid))];
    const detail = `The ${measure} on this filing is ${money(value)}. The same registrant and client filed ${money(s)} in earlier periods this year, with a median report of ${money(m)}; the two together are ${money(expected)}.`;
    // Within 1 percent, inclusive; the multiplication keeps whole-number boundaries exact.
    return Math.abs(value - expected) * 100 <= expected
      ? outcome("rules_it_out", `${detail} The filing amount is within 1 percent of that total, which fits a year-to-date figure.`, refs)
      : outcome("does_not_rule_it_out", `${detail} The filing amount is not within 1 percent of that total.`, refs);
  },
};

export const paAmend: CheckDef = {
  id: "pa_amend",
  question: "Was this filing amended?",
  settledBy: "code",
  async run(lead, ctx) {
    const f = leadFiling(lead, ctx);
    if (!f) return filingMissing(lead);
    const amendments = ctx.filings
      .filter((g) => g.filing_uuid !== f.filing_uuid && samePair(g, f) && g.filing_year === f.filing_year && g.filing_period === f.filing_period && isAmendment(g))
      .sort((a, b) => (a.dt_posted < b.dt_posted ? 1 : a.dt_posted > b.dt_posted ? -1 : 0));
    const a = amendments[0];
    if (!a) return outcome("does_not_rule_it_out", "No amendment to this filing is on file for its registrant, client, year and period.", [ref(f.filing_uuid)]);
    const m = rowField(lead, "measure") === "expenses" ? "expenses" : "income";
    const was = amount(f, m);
    const now = amount(a, m);
    const figures = was !== null && now !== null ? ` It reports ${m} of ${money(now)}; this filing reports ${money(was)}.` : "";
    return outcome(
      "rules_it_out",
      `An amendment (${a.filing_type}, posted ${a.dt_posted || "date not given"}) covers the same registrant, client, year and period.${figures}`,
      [ref(a.filing_uuid), ref(f.filing_uuid)],
    );
  },
};

export const paMerge: CheckDef = {
  id: "pa_merge",
  question: "Did two registrants merge?",
  settledBy: "person",
  async run(lead, ctx) {
    const f = leadFiling(lead, ctx);
    if (!f) return filingMissing(lead);
    const same = (g: FilingRow) => g.registrant_id === f.registrant_id || (f.registrant_name !== "" && g.registrant_name === f.registrant_name);
    const counts = new Map<string, { name: string; n: number }>();
    for (const g of ctx.filings.filter(same)) {
      const k = g.registrant_id;
      counts.set(k, { name: g.registrant_name, n: (counts.get(k)?.n ?? 0) + 1 });
    }
    const list = [...counts].map(([id, v]) => `${id} (${v.name}, ${v.n} filing${v.n === 1 ? "" : "s"})`).join("; ");
    return outcome(
      "needs_you",
      `Registrant ids on file under this filer's name or id: ${list}. More than one id under one name can mean a merger; the records do not say.`,
      [ref(f.filing_uuid)],
    );
  },
};

export const PEER_ANOMALY_CHECKS: readonly CheckDef[] = [paYtd, paAmend, paMerge];
