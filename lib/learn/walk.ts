// Task 32b/32c: the five screens' facts (./types.ts) built in code from checked lobbying filings, with no model call. The rows
// come from a finished investigation's solid map lines (./from-map.ts) or from every filing that names a picked bill (32c).
// Each missing piece has a defined, honest version: no bill, no outside firm, no amount, one filer, no records at all, results
// cut short, a bill from another Congress. Sentences reuse the Task 31 templates: the filer is the one who reports, "lobbied
// on", never a side, a motive or an effect (product rule 4).
import { formatUsd } from "@/components/evidence/style";
import { readWindow } from "@/lib/bill/words";
import { recordUrl } from "@/lib/map/record-url";
import { panelFacts, type FactRow } from "@/lib/panel/facts";
import { billLine, billNumberLabel, congressEnds, measureKind, monthsPhrase, ownFiling, summarySentence } from "@/lib/plain/summary";
import { plainText } from "@/lib/plain/words";
import { ordinal, yearsOf } from "@/lib/sources/lda";
import type { LearnBill, LearnStory, LearnThread, StoryLink } from "./types";
import { dateWords, guessesFor, listWords } from "./words";

/** A bill as the app holds it: from its Congress.gov record, or only its number when no record was read. */
export type WalkBill = {
  readonly type: string;
  readonly number: string;
  readonly congress: number;
  readonly title: string | null;
  readonly url: string;
  readonly summary: string | null;
  readonly latest: { readonly date: string; readonly text: string } | null;
  /** The record's actions, for the bill line's status; null when the app holds no record. */
  readonly actions: readonly { readonly text: string }[] | null;
  /** YYYY-MM-DD the record was read; null when none was. */
  readonly read: string | null;
};

export type WalkInput = {
  /** "map": the forms drawn on an investigation's map, a part of what is on record. "bill": every form that names a picked bill. */
  readonly from: "map" | "bill";
  /** What the person asked, in their own words; null when unknown. */
  readonly question: string | null;
  readonly bill: WalkBill | null;
  /** Checked lobbying filings, one per form, amendments applied; for a bill, the ones that name it. */
  readonly rows: readonly FactRow[];
  /** Every form on record that names the bill, when the app counted them all. */
  readonly onRecord: number | null;
  /** The search sent back only its first N filings. */
  readonly searchCut: number | null;
  /** lda.gov was too busy to answer every page: search results read of those listed, when known (the CHIPS run, 2026-12-17). */
  readonly busy?: ({ readonly read?: number; readonly of?: number; readonly searches?: number } & Parameters<typeof readWindow>[0]) | null;
  /** Boxes the map left off (its cap). */
  readonly leftOff: number;
  /** Other bills on the map, by label. */
  readonly otherBills: readonly string[];
  /** Why there are no rows, when there are none. */
  readonly none: "no_records" | "not_lobbying" | "could_not_check" | "too_many";
  /** YYYY-MM-DD */
  readonly today: string;
  readonly search: LearnStory["search"];
};

const urlOf = (r: FactRow): string => recordUrl(r.ref) ?? "";
const newestFirst = (a: FactRow, b: FactRow) => (b.date ?? "").localeCompare(a.date ?? "") || a.ref.localeCompare(b.ref);
const newest = (rs: readonly FactRow[]): FactRow => [...rs].sort(newestFirst)[0] as FactRow;
const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The Congress in session on `today` (YYYY-MM-DD): the first whose end date is still ahead. */
export function currentCongress(today: string): number {
  let n = Math.floor((Number(today.slice(0, 4)) - 1789) / 2);
  while (congressEnds(n) <= today) n++;
  return n;
}

const labelOf = (b: WalkBill): string => billNumberLabel(b.type, b.number);

function learnBill(b: WalkBill, i: WalkInput): LearnBill {
  const label = labelOf(b);
  const now = currentCongress(i.today);
  const [from, to] = yearsOf(b.congress);
  const scope = [
    ...(b.congress !== now ? [`This is ${label} of the ${ordinal(b.congress)} Congress (${from} to ${to}). Bill numbers start over every Congress, so ${label} in today's ${ordinal(now)} Congress is a different bill.`] : []),
    `A form counts here only when it names ${label} of the ${ordinal(b.congress)} Congress.`,
    ...(i.otherBills.length > 0 ? [`The map also shows ${listWords(i.otherBills)}; this walkthrough follows ${label}.`] : []),
  ];
  const line = b.actions !== null && b.title
    ? billLine({ congress: b.congress, type: b.type, number: b.number, title: b.title, latestAction: b.latest ? { actionDate: b.latest.date, text: b.latest.text } : null, actions: b.actions }, b.read ?? i.today)
    : `${label} is ${measureKind(b.type)} in the ${ordinal(b.congress)} Congress.`;
  return {
    label,
    title: b.title,
    line,
    summary: b.summary,
    gloss: null,
    url: b.url,
    scope,
    latestAction: b.latest ? `${dateWords(b.latest.date)}: “${b.latest.text}”` : null,
    checked: dateWords(b.read ?? i.today),
  };
}

/** One organization, by its filed client id, with its forms. */
type Org = { id: number; name: string; rows: FactRow[] };
function orgsOf(rows: readonly FactRow[]): Org[] {
  const by = new Map<number, Org>();
  for (const r of rows) {
    if (!r.client) continue;
    const o = by.get(r.client.id) ?? { id: r.client.id, name: r.client.name, rows: [] };
    by.set(r.client.id, { ...o, rows: [...o.rows, r] });
  }
  return [...by.values()].sort((a, b) => b.rows.length - a.rows.length || a.name.localeCompare(b.name));
}

/** The form the story follows: a hired firm's report with the largest amount, else an in-house one, else one with no amount. */
function threadRow(rows: readonly FactRow[]): FactRow | null {
  const rank = (a: FactRow, b: FactRow) => (b.amountUsd ?? -1) - (a.amountUsd ?? -1) || newestFirst(a, b);
  const withClient = rows.filter((r) => r.client !== null && r.firm !== null);
  const hired = withClient.filter((r) => !ownFiling(r));
  const pool = hired.length > 0 ? hired : withClient;
  return [...pool].sort(rank)[0] ?? null;
}

const NO_AMOUNT = "A form can give no dollar amount: a report for less than $5,000 leaves it out, and a registration never has one.";

function learnThread(r: FactRow, bill: string | null): LearnThread {
  const client = (r.client as { name: string }).name;
  const filer = (r.firm as { name: string }).name;
  const inHouse = ownFiling(r);
  const months = r.period ? monthsPhrase([r.period]) : null;
  const when = months ? ` ${months}` : "";
  const scope = bill ? `, not just ${bill}` : ", on every issue the form lists";
  const amount = r.amountUsd === null ? null : formatUsd(r.amountUsd);
  const official = amount && r.amountKind ? `${amount} ${r.amountKind}, on the 1 filing shown here` : null;
  const caveat = amount === null
    ? NO_AMOUNT
    : `${inHouse ? `That covers all of ${client}'s own lobbying` : `That covers all the lobbying ${filer} did for ${client}`}${when}${scope}. The form does not say how much went to any one issue.`;
  return {
    client,
    short: client,
    firm: inHouse ? null : filer,
    amount,
    under: amount === null ? "on this form" : r.amountKind === "expenses" ? "spent on lobbying" : "paid to the firm",
    sentence: summarySentence("client", client, [r], panelFacts([r], "client")),
    box: official ? plainText(official, { bill: false }) : null,
    boxOfficial: official,
    caveat,
    activity: null,
    posted: r.date ? dateWords(r.date) : null,
    url: urlOf(r),
  };
}

function emptyText(i: WalkInput): string {
  if (i.none === "could_not_check") return "Could not check. The records could not all be read just now, so nothing is shown rather than a guess.";
  if (i.none === "too_many") return `Too many forms name ${i.bill ? labelOf(i.bill) : "this"} to read them all at once, so nothing is shown rather than part of them.`;
  if (i.none === "not_lobbying") return "This map shows no lobbying forms, so there is nothing for this walkthrough to follow.";
  return i.bill
    ? `No records found. No lobbying form the app checked names ${labelOf(i.bill)} in the ${ordinal(i.bill.congress)} Congress, so there is nothing to walk through.`
    : "No records found. The lobbying forms the app searched hold nothing for this question, so there is nothing to walk through.";
}

function shownText(i: WalkInput, forms: number, bill: string | null): string | null {
  const ofRecord = bill && i.onRecord !== null && i.onRecord > forms;
  const what = bill ? ` for ${bill}` : "";
  const busy = i.busy
    ? i.busy.read !== undefined && i.busy.of !== undefined
      ? `lda.gov was busy partway through ${(i.busy.searches ?? 1) === 1 ? "one search" : `${i.busy.searches} searches`}${what}, so the app read ${i.busy.read.toLocaleString("en-US")} of ${(i.busy.searches ?? 1) === 1 ? "its" : "their"} ${i.busy.of.toLocaleString("en-US")} results and the rest were not read. More organizations may have lobbied on it.`
      : `lda.gov was busy, so the app read only part of the search results${what} and the rest were not read. More organizations may have lobbied on it.`
    : null;
  const window = i.busy ? readWindow(i.busy, true) : "";
  const parts = [
    ...(busy ? [busy] : []),
    ...(window ? [window] : []),
    ...(ofRecord ? [`These are ${forms.toLocaleString("en-US")} of the ${(i.onRecord as number).toLocaleString("en-US")} forms on record that name ${bill}, so more organizations may have lobbied on it.`] : []),
    ...(i.searchCut !== null && !busy ? [`The search sent back only its first ${i.searchCut.toLocaleString("en-US")} forms, and there are more on record, so this is not every organization.`] : []),
    ...(i.leftOff > 0 ? [`${plural(i.leftOff, "more box was", "more boxes were")} left off the map.`] : []),
    ...(!busy && !ofRecord && i.searchCut === null && i.from === "map" && i.onRecord === null ? [`These are the forms drawn on this map. Other forms on record may name ${bill ?? "the same organizations"} too.`] : []),
  ];
  return parts.length > 0 ? parts.join(" ") : null;
}

const link = (o: Org): StoryLink => ({ name: o.name, url: urlOf(newest(o.rows)) });

export function walkStory(i: WalkInput): LearnStory {
  const bill = i.bill ? learnBill(i.bill, i) : null;
  const label = i.bill ? labelOf(i.bill) : null;
  const heading = i.bill
    ? i.bill.title ? `${label}: ${i.bill.title}` : `${label} (${ordinal(i.bill.congress)} Congress)`
    : i.question ? `Your question: “${i.question}”` : "The forms on this map";
  const rows = i.rows;
  const orgs = orgsOf(rows);
  const t = threadRow(rows);
  const thread = t ? learnThread(t, label) : null;
  const threadId = t?.client?.id;
  const others = orgs.filter((o) => o.id !== threadId);
  const ownOnly = others.find((o) => o.rows.every(ownFiling));
  const hiredOrg = thread?.firm === null ? others.find((o) => o.rows.some((r) => !ownFiling(r) && r.firm !== null)) : undefined;
  const hiredRow = hiredOrg ? newest(hiredOrg.rows.filter((r) => !ownFiling(r))) : null;
  const months = monthsPhrase(rows.flatMap((r) => (r.period ? [r.period] : []))) ?? "";
  const names = orgs.length;
  const how = label
    ? summarySentence("bill", label, rows, panelFacts(rows, "bill"))
    : `${plural(names, "organization")} ${names === 1 ? "is" : "are"} named on ${plural(rows.length, "lobbying form")}${months ? `, ${months}` : ""}. They are counted by the ID number on each form, so one that hired two firms counts twice.`;
  return {
    heading,
    ask: !label ? "How many companies and groups do these forms name?" : i.from === "map" ? "How many companies and groups on this map lobbied on it?" : "How many companies and groups lobbied on it?",
    bill,
    noBill: label
      ? null
      : i.otherBills.length > 0
        ? `No line on this map ties a form to ${listWords(i.otherBills)}, so this walkthrough follows the organizations and lobbying firms on its forms.`
        : "No bill is on this map, so this walkthrough follows the organizations and lobbying firms on its forms.",
    empty: rows.length === 0 ? emptyText(i) : null,
    guesses: guessesFor(Math.max(1, names)),
    count: {
      names,
      unit: names === 1 ? "organization" : "organizations",
      forms: rows.length,
      months,
      how,
      source: rows.length > 0 ? urlOf(newest(rows)) : "",
      shown: shownText(i, rows.length, label),
      lead: label ? `Some of the organizations on the forms that name ${label}:` : "Some of the organizations on these forms:",
    },
    featured: others.slice(0, 8).map(link),
    inHouse: thread?.firm !== null && ownOnly ? link(ownOnly) : null,
    hired: hiredOrg && hiredRow ? { name: hiredOrg.name, firm: (hiredRow.firm as { name: string }).name, url: urlOf(hiredRow) } : null,
    thread,
    unknowns: { contacted: null },
    search: i.search,
  };
}
