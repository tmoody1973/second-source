// Task 32a: the five "New to this?" screens' facts, written by code from saved records (lib/learn/no-fakes.json), no model.
// The screens take a LearnStory as props, so Task 32b can build the same shape from any investigation's records.
// Sentences reuse the Task 31 templates (lib/plain): the firm is the filer, "lobbied on", "reported", no side, no motive.
import { formatUsd } from "@/components/evidence/style";
import type { RecordRef } from "@/lib/domain";
import { ldaPrintUrl } from "@/lib/hunts/common";
import { panelFacts, type FactRow } from "@/lib/panel/facts";
import { billLine, monthsPhrase, summarySentence } from "@/lib/plain/summary";
import { plainText } from "@/lib/plain/words";
import data from "./no-fakes.json";
import type { LearnStory, StoryLink } from "./types";
import { dateWords, listWords } from "./words";
import { verdict } from "./verdict";

export type { LearnStory, StoryLink } from "./types";

const BILL_LABEL: Readonly<Record<string, string>> = { S: "S.", HR: "H.R." };
const billLabel = (type: string, number: string): string => `${BILL_LABEL[type] ?? type} ${number}`;
/** A filed government body in plain case: "HOUSE OF REPRESENTATIVES" -> "the House of Representatives". */
const bodyWords = (filed: string): string =>
  `the ${filed.toLowerCase().replace(/\b[a-z]+/g, (w) => (["of", "the", "and", "for", "on"].includes(w) ? w : w[0]!.toUpperCase() + w.slice(1)))}`;

type Report = (typeof data.names)[number]["reports"][number];
const latest = (rs: readonly Report[]): Report => [...rs].sort((a, b) => b.posted.localeCompare(a.posted))[0] as Report;
const nameLink = (name: string): StoryLink => {
  const n = data.names.find((x) => x.name === name);
  if (!n) throw new Error(`not in the saved records: ${name}`);
  return { name, url: ldaPrintUrl(latest(n.reports).uuid) };
};

const GUESSES = [{ label: "About 5", value: 5 }, { label: "About 20", value: 20 }, { label: "About 60", value: 60 }] as const;

/** The thread's filing as a panel fact row, so the Task 31 summary template writes its sentence. */
function threadRow(): FactRow {
  const t = data.thread;
  return {
    ref: `lda:${t.uuid}` as RecordRef,
    date: t.posted.slice(0, 10),
    year: Number(t.period.slice(3)),
    period: t.period,
    periodKey: Number(t.period.slice(3)) * 10 + Number(t.period[1]),
    typeCode: t.period.slice(0, 2),
    typeWords: "Report",
    noActivity: false,
    replaces: 0,
    firm: { id: t.firmId, name: t.firm },
    client: { id: t.clientId, name: t.short },
    amountUsd: Number(t.amount),
    amountKind: "income",
    onBehalfOf: false,
    lobbyists: [],
  };
}

/** The S. 1367 story, from the saved records alone. */
export function noFakesStory(): LearnStory {
  const b = data.bill;
  const label = billLabel(b.type, b.number);
  const reports = data.names.flatMap((n) => n.reports);
  const names = data.names.length;
  const t = data.thread;
  const rows = [threadRow()];
  const months = monthsPhrase([t.period]) ?? "";
  const amount = formatUsd(Number(t.amount));
  const newest = latest(reports);
  const official = `${amount} income, on the 1 filing shown here`;
  const allMonths = monthsPhrase(reports.map((r) => r.period)) ?? "";
  // The short title and the number: "Who lobbied on the NO FAKES Act (S. 1367)?". The server reads a bare number as the current Congress.
  const question = `Who lobbied on the ${b.title.replace(/ of \d{4}$/, "")} (${label})?`;
  return {
    heading: `${label}: the ${b.title}`,
    ask: "How many companies and groups lobbied on it?",
    bill: {
      label,
      title: b.title,
      line: billLine({ congress: b.congress, type: b.type, number: b.number, title: b.title, latestAction: { actionDate: b.latestAction.date, text: b.latestAction.text }, actions: b.actions }, data.retrieved),
      summary: b.summary,
      gloss: b.gloss,
      url: b.url,
      scope: [`Four bills in this Congress are called the NO FAKES Act. This story follows ${label} only: ${listWords(b.namesakes.map((n) => billLabel(n.type, n.number)))} are left out, and a form counts only when it names ${label}.`],
      latestAction: `${dateWords(b.latestAction.date)}: “${b.latestAction.text}”`,
      checked: dateWords(data.retrieved),
    },
    noBill: null,
    empty: null,
    guesses: GUESSES,
    count: {
      names,
      unit: "company and group names",
      forms: reports.length,
      months: allMonths,
      how: `Counted by the name written on each of ${reports.length.toLocaleString("en-US")} lobbying forms that name ${label}. A group listed under two names counts twice, so the number of groups may be a little lower.`,
      source: ldaPrintUrl(newest.uuid),
      shown: null,
      lead: `Forms that name ${label}, ${allMonths}, include some names you may know:`,
    },
    featured: data.featured.map(nameLink),
    inHouse: nameLink(data.inHouse),
    hired: null,
    thread: {
      client: t.client,
      short: t.short,
      firm: t.firm,
      amount,
      under: "paid to the firm",
      sentence: summarySentence("client", t.short, rows, panelFacts(rows, "client")),
      box: plainText(official, { bill: false }),
      boxOfficial: official,
      caveat: `That covers all the lobbying ${t.firm} did for ${t.short} ${months}, not just ${label}. The form lists these topics together and does not say how much went to any one of them:`,
      activity: t.activity,
      posted: dateWords(t.posted),
      url: ldaPrintUrl(t.uuid),
    },
    unknowns: { contacted: listWords(t.contacted.map(bodyWords)) },
    search: { href: `/?q=${encodeURIComponent(question)}`, label: "Search the records yourself", bill: `${b.type.toLowerCase()}${b.number}-${b.congress}` },
  };
}

/** Every sentence the story puts on a screen, for the wording checks. */
export const storyText = (s: LearnStory): string[] =>
  [
    s.heading, s.ask, s.noBill, s.empty, s.bill?.line, s.bill?.summary, s.bill?.gloss, s.bill?.latestAction, ...(s.bill?.scope ?? []),
    s.count.how, s.count.shown, s.count.lead, verdict(s, 20), s.thread?.sentence, s.thread?.box, s.thread?.caveat, s.unknowns.contacted,
  ].filter((x): x is string => typeof x === "string");
