// Which Congress a bill question means (the owner's S. 1367 bug, 2026-12-17). Bill numbers start over every Congress, so a bare
// "S. 1367" is the current Congress's; a year or a Congress named in the question picks that one. Worked out from the question
// alone, before the agent runs: the agent is told which, the map keeps only these bill boxes, and the screen says which.
import { easternDay } from "@/lib/eastern-day";
import { billNodeId } from "@/lib/map/bill-node";
import { billLabel, billsIn, congressOf, ordinal, withoutBills, yearsOf, type BillRef } from "@/lib/sources/lda";
import type { StreamEvent } from "@/lib/stream/events";

export type BillScope = {
  bills: BillRef[];
  /** "S. 1367" for each bill. */
  labels: string[];
  /** The map's box id for each bill: "bill:s1367-119". */
  ids: string[];
  congress: number;
  years: [number, number];
  /** The Congress of today's date. */
  current: number;
  /** True when the question named a year or a Congress. */
  named: boolean;
};

/** The Congress a question names, from what is left once its bill numbers are taken out (so "H.R. 2025" is not a year). */
function namedCongress(rest: string, year: number): number | null {
  const c = /\b(\d{2,3})(?:st|nd|rd|th)\s+Congress\b/i.exec(rest);
  if (c) return Number(c[1]);
  // A fiscal year ("Fiscal Year 2025", "FY2025") or the year in an Act's title ("Act of 2024", "Act, 2024") is not a year the
  // bill was before Congress (review I3): the NDAA for Fiscal Year 2025 is the 118th Congress's H.R. 8070, not the 119th's.
  const y = /(?<!\b(?:Fiscal\s+Year|FY|Act,?(?:\s+of)?)\s*)\b(19\d{2}|20\d{2})\b/i.exec(rest);
  if (y) return congressOf(Number(y[1]));
  // A fiscal year begins on October 1 of the year before, and its NDAA and appropriations are written then.
  const fy = /\b(?:Fiscal\s+Year|FY)\s*(19\d{2}|20\d{2})\b/i.exec(rest);
  if (fy) return congressOf(Number(fy[1]) - 1);
  if (/\bthis year\b/i.test(rest)) return congressOf(year);
  if (/\blast year\b/i.test(rest)) return congressOf(year - 1);
  return null;
}

export function billScope(question: string, now: Date): BillScope | null {
  const found = billsIn(question);
  if (found.length === 0) return null;
  const year = Number(easternDay(now).slice(0, 4)); // Washington's year, as the rest of the app (quality 13)
  const current = congressOf(year);
  const named = namedCongress(withoutBills(question), year);
  const congress = named ?? current;
  const bills = found.map((b) => ({ ...b, congress }));
  return { bills, labels: bills.map(billLabel), ids: bills.map(billNodeId), congress, years: yearsOf(congress), current, named: named !== null };
}

const span = (c: number): string => yearsOf(c).join("-");
const which = (c: number, current: number): string => (c === current ? `the current Congress (${span(c)})` : `the ${ordinal(c)} Congress (${span(c)})`);
const askAbout = (labels: readonly string[], c: number): string => `Who lobbied on ${labels.join(" and ")} in the ${ordinal(c)} Congress?`;

/** The screen's words for the pick, and a question that searches the other one: the one before, or the current one. */
export function scopeEvent(s: BillScope): Extract<StreamEvent, { type: "bill_scope" }> {
  const bills = s.labels.join(" and ");
  const asked = s.named && s.congress !== s.current ? ", as asked" : "";
  const other = s.congress === s.current ? s.congress - 1 : s.current;
  const label = other === s.current ? `Search ${bills} from ${which(other, s.current)} instead` : `Search ${bills} from ${span(other)} instead`;
  return {
    type: "bill_scope",
    text: `Showing ${bills} from ${which(s.congress, s.current)}${asked}. Bill numbers start over every two years.`,
    other: { label, question: askAbout(s.labels, other) },
  };
}
