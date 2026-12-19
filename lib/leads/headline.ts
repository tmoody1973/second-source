import type { PatternId } from "@/lib/hunts";
import { money, periodLabel } from "@/lib/checks/shared";

/** Plain names shown on screen (docs/COMPONENTS.md, "First six lead types"). */
export const PLAIN_NAMES: Readonly<Record<PatternId, string>> = {
  peer_anomaly: "Spending far outside this filer's normal",
  one_shot_whale: "One-time top-tier client",
  boilerplate: "Copy-and-paste filings",
  slip: "The filing that breaks the pattern",
  revolving_door: "Former official now lobbying",
  foreign_principal: "Foreign entity listed on a client's filing", // rules review minor 6: the filing lists it; "behind" implies control
};

type Row = Readonly<Record<string, string>>;
const n = (s: string | undefined): number | null => (s === undefined || s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));
const when = (r: Row): string => [r.filing_period && periodLabel(r.filing_period), r.filing_year].filter(Boolean).join(" ");
const sentence = (s: string): string => s.replace(/\s+/g, " ").trim();

const SLIP: Readonly<Record<string, (r: Row) => string>> = {
  long_description: (r) => `One activity description is far longer than this filer's usual (${r.norm}).`,
  amendment_pair: (r) => `An amendment sits beside the report it amends (${r.detail}).`,
};

// Records and dates only (rule 4). Names from records are left to the node, so a headline never carries free text.
const TEMPLATES: Readonly<Record<PatternId, (r: Row) => string>> = {
  peer_anomaly: (r) => {
    const v = n(r.measure_value);
    const med = n(r.group_median);
    const ratio = n(r.ratio_to_median);
    return sentence(`The ${when(r)} filing shows ${r.measure || "an amount"}${v === null ? "" : ` of ${money(v)}`}${ratio === null ? "" : `, ${ratio} times`} this filer's median${med === null ? "" : ` of ${money(med)}`}${r.group_n ? ` across ${r.group_n} filings` : ""}.`);
  },
  one_shot_whale: (r) => {
    const sum = n(r.group_sum);
    return sentence(`This client appears in ${r.group_count || "one"} filing${r.group_count === "1" ? "" : "s"}${sum === null ? "" : `, ${money(sum)} in total ${r.measure || "amount"}`}${r.sum_percentile_rank ? `, at the ${r.sum_percentile_rank} percentile of client totals` : ""}.`);
  },
  boilerplate: (r) =>
    sentence(`The same wording appears in ${r.n_filings || "several"} filings from ${r.n_registrants || "several"} registrants and ${r.n_clients || "several"} clients.`),
  slip: (r) => {
    if (r.kind?.startsWith("rare_field:")) return sentence(`A field this filer usually leaves empty is filled in on this filing: ${r.kind.slice(11)} (${r.norm}).`);
    return sentence(SLIP[r.kind ?? ""]?.(r) ?? "This filing departs from the filer's own pattern.");
  },
  revolving_door: (r) =>
    sentence(`${r.lobbyist || "A lobbyist"} lists a past government post whose text matches ${r.government_entity || "an entity named on the filing"}.`),
  foreign_principal: (r) => {
    const pct = n(r.ownership_percentage);
    return sentence(`${r.foreign_entity || "A foreign entity"} is listed${pct === null ? " with no readable ownership percentage" : ` at ${pct} percent ownership`}${r.country ? ` (country ${r.country})` : ""}.`);
  },
};

export const headlineFor = (p: PatternId, row: Row): string => TEMPLATES[p](row);
