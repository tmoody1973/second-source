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
import { verdict } from "./verdict";

export type StoryLink = { readonly name: string; readonly url: string };

export type LearnStory = {
  readonly bill: {
    /** "S. 1367" */
    readonly label: string;
    readonly title: string;
    /** billLine: what Congress.gov says it is, and whether it has passed. */
    readonly line: string;
    /** Congress's researchers' own first sentence, quoted. */
    readonly summary: string;
    /** That sentence in plain words, shown beside it. */
    readonly gloss: string;
    readonly url: string;
    /** Other bills with the same short title: "H.R. 2794, S. 4591 and H.R. 8915". */
    readonly namesakes: string;
    readonly latestAction: string;
    /** The day these records were read from Congress.gov and lda.gov, in words. */
    readonly checked: string;
  };
  readonly guesses: readonly { readonly label: string; readonly value: number }[];
  readonly count: { readonly names: number; readonly forms: number; readonly months: string; readonly how: string; readonly source: string };
  readonly featured: readonly StoryLink[];
  readonly inHouse: StoryLink;
  readonly thread: {
    readonly client: string;
    readonly short: string;
    readonly firm: string;
    readonly amount: string;
    /** "<Firm>, a lobbying firm, reported that <Client> paid it $X for lobbying from <months>." */
    readonly sentence: string;
    /** What a box on the map says: the same words as the workspace map. */
    readonly box: string;
    readonly caveat: string;
    /** The form's own words for what was lobbied on. */
    readonly activity: string;
    readonly posted: string;
    readonly url: string;
  };
  readonly unknowns: { readonly contacted: string };
};

const BILL_LABEL: Readonly<Record<string, string>> = { S: "S.", HR: "H.R." };
const billLabel = (type: string, number: string): string => `${BILL_LABEL[type] ?? type} ${number}`;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2025-04-09" -> "April 9, 2025" */
const dateWords = (iso: string): string => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${d}, ${y}`;
};
/** "a, b and c" */
const listWords = (xs: readonly string[]): string => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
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
  return {
    bill: {
      label,
      title: b.title,
      line: billLine({ congress: b.congress, type: b.type, number: b.number, title: b.title, latestAction: { actionDate: b.latestAction.date, text: b.latestAction.text }, actions: b.actions }, data.retrieved),
      summary: b.summary,
      gloss: b.gloss,
      url: b.url,
      namesakes: listWords(b.namesakes.map((n) => billLabel(n.type, n.number))),
      latestAction: `${dateWords(b.latestAction.date)}: “${b.latestAction.text}”`,
      checked: dateWords(data.retrieved),
    },
    guesses: GUESSES,
    count: {
      names,
      forms: reports.length,
      months: monthsPhrase(reports.map((r) => r.period)) ?? "",
      how: `Counted by the name written on each of ${reports.length.toLocaleString("en-US")} lobbying forms that name ${label}. A group listed under two names counts twice, so the number of groups may be a little lower.`,
      source: ldaPrintUrl(newest.uuid),
    },
    featured: data.featured.map(nameLink),
    inHouse: nameLink(data.inHouse),
    thread: {
      client: t.client,
      short: t.short,
      firm: t.firm,
      amount,
      sentence: summarySentence("client", t.short, rows, panelFacts(rows, "client")),
      box: plainText(`${amount} income, on the 1 filing shown here`, { bill: false }),
      caveat: `That covers all the lobbying ${t.firm} did for ${t.short} ${months}, not just ${label}. The form lists these topics together and does not say how much went to any one of them:`,
      activity: t.activity,
      posted: dateWords(t.posted),
      url: ldaPrintUrl(t.uuid),
    },
    unknowns: { contacted: listWords(t.contacted.map(bodyWords)) },
  };
}

/** Every sentence the story puts on a screen, for the wording checks. */
export const storyText = (s: LearnStory): string[] => [
  s.bill.line, s.bill.summary, s.bill.gloss, s.bill.latestAction, s.count.how, verdict(s, 20),
  s.thread.sentence, s.thread.box, s.thread.caveat, s.unknowns.contacted,
];
