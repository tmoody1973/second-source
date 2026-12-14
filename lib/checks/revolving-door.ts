import { pyStrip } from "@/lib/hunts/common";
import { couldNot, filingMissing, leadFiling, missingField, missingTable, outcome, ref, rowField, uuidOf } from "./shared";
import type { CheckDef } from "./types";

const YEAR = /\b(?:19|20)\d{2}\b/g;
const OPEN_ENDED = /\b(?:present|current)\b/i;
const FULL_YEARS_NEEDED = 2;

export const rdIdentity: CheckDef = {
  id: "rd_identity",
  question: "Is this a different person with the same name?",
  settledBy: "code",
  async run(lead, ctx) {
    const who = rowField(lead, "lobbyist");
    if (who === undefined || who === "") return missingField("lobbyist");
    if (!ctx.activities) return missingTable("activities");
    const filings = new Set(lead.evidenceRefs.filter((r) => r.startsWith("lda:")).map(uuidOf));
    const ids = new Set<string>();
    for (const a of ctx.activities) {
      if (filings.has(a.filing_uuid) && pyStrip(`${a.lobbyist_first_name} ${a.lobbyist_last_name}`) === who && a.lobbyist_id !== "") ids.add(a.lobbyist_id);
    }
    const refs = lead.evidenceRefs;
    if (ids.size === 1) {
      const [id] = ids;
      return outcome("does_not_rule_it_out", `Lobbyist id ${id} is the one filed under the name ${who} on every filing cited, so the records give no sign of a second person.`, refs);
    }
    return outcome(
      "needs_you",
      ids.size === 0
        ? `No lobbyist id was found under the name ${who} on the filings cited.`
        : `The name ${who} appears with ${ids.size} different lobbyist ids on the filings cited: ${[...ids].sort().join(", ")}.`,
      refs,
    );
  },
};

export const rdWindow: CheckDef = {
  id: "rd_window",
  question: "Did the listed post end before any cooling-off window?",
  settledBy: "code",
  async run(lead, ctx) {
    const cp = rowField(lead, "covered_position");
    if (cp === undefined) return missingField("covered_position");
    const f = leadFiling(lead, ctx);
    if (!f) return filingMissing(lead);
    const filingYear = Number(f.filing_year);
    if (!Number.isInteger(filingYear)) return couldNot(`filing ${f.filing_uuid} has no filing year`);
    const refs = [ref(f.filing_uuid)];
    if (OPEN_ENDED.test(cp)) return outcome("needs_you", "The listed post text says the post is current or runs to the present, so no end year can be read from it.", refs);
    const years = (cp.match(YEAR) ?? []).map(Number);
    if (years.length === 0) return outcome("needs_you", "The listed post text gives no year, so its end cannot be read from it.", refs);
    const end = Math.max(...years);
    const gap = filingYear - end - 1;
    return gap >= FULL_YEARS_NEEDED
      ? outcome("rules_it_out", `The latest year in the listed post text is ${end}; the filing year is ${filingYear}, with ${gap} full years between.`, refs)
      : outcome("does_not_rule_it_out", `The latest year in the listed post text is ${end}; the filing year is ${filingYear}, with ${Math.max(gap, 0)} full years between, fewer than the ${FULL_YEARS_NEEDED} needed.`, refs);
  },
};

export const rdPermitted: CheckDef = {
  id: "rd_permitted",
  question: "Is the contact documented as permitted?",
  settledBy: "person",
  async run(lead, ctx) {
    const cp = rowField(lead, "covered_position");
    if (cp === undefined || cp === "") return missingField("covered_position");
    const f = leadFiling(lead, ctx);
    if (!f) return filingMissing(lead);
    return outcome(
      "needs_you",
      `Listed post text: ${cp}. Filing ${f.filing_uuid}, posted ${f.dt_posted || "date not given"}, names ${rowField(lead, "government_entity") || "the entity in the filing"}.`,
      [ref(f.filing_uuid)],
    );
  },
};

export const REVOLVING_DOOR_CHECKS: readonly CheckDef[] = [rdIdentity, rdWindow, rdPermitted];
