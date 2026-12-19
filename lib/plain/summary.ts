// Task 31: the one plain-English sentence an Everyone panel opens with. Written by code from the panel's own rows and facts
// (lib/panel/facts.ts), never by the model, with the counting rules reused (countedRows, sum), so its figure is the panel's.
// Pure functions over filing facts: the beginner walkthrough (Task 32) reuses them.
// The filer is the one who reports: an outside firm reports what it was paid; a client reports nothing; an in-house filer
// reports its own spending. Records and dates only (product rule 4): "lobbied on", "reported", no motive.
import { countedRows, countsSubcontracts, sum, type FactRow, type Facts, type SubjectKind } from "@/lib/panel/facts";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Each period label's first and last month, 0-based. */
const SPANS: Readonly<Record<string, readonly [number, number]>> = {
  Q1: [0, 2], Q2: [3, 5], Q3: [6, 8], Q4: [9, 11], "Mid-year": [0, 5], "Year-end": [6, 11],
};

/** "Q3 2026" as [first month, last month] counted from year 0; null for a label that is not a filing period. */
export function periodMonths(label: string): readonly [number, number] | null {
  const m = /^(Q[1-4]|Mid-year|Year-end) (\d{4})$/.exec(label);
  const span = m ? SPANS[m[1] as string] : undefined;
  if (!m || !span) return null;
  const y = Number(m[2]) * 12;
  return [y + span[0], y + span[1]];
}

const monthYear = (k: number): [string, number] => [MONTHS[k % 12] as string, Math.floor(k / 12)];

/** "Q3 2026" -> "July–September 2026"; any other text comes back unchanged. */
export function periodWords(label: string): string {
  const p = periodMonths(label);
  if (!p) return label;
  const [[a, ya], [b, yb]] = [monthYear(p[0]), monthYear(p[1])];
  return ya === yb ? `${a}–${b} ${yb}` : `${a} ${ya}–${b} ${yb}`;
}

/** The months a set of filing periods cover, as "from July to September 2026"; null when none is a filing period. */
export function monthsPhrase(labels: readonly string[]): string | null {
  const spans = labels.map(periodMonths).filter((s) => s !== null);
  if (spans.length === 0) return null;
  const [[a, ya], [b, yb]] = [monthYear(Math.min(...spans.map((s) => s[0]))), monthYear(Math.max(...spans.map((s) => s[1])))];
  return ya === yb ? `from ${a} to ${b} ${yb}` : `from ${a} ${ya} to ${b} ${yb}`;
}

const usd = (n: number): string => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const forms = (n: number): string => count(n, "lobbying form");
const when = (rows: readonly FactRow[]): string | null => monthsPhrase(rows.flatMap((r) => (r.period ? [r.period] : [])));
const sp = (phrase: string | null): string => (phrase ? ` ${phrase}` : "");
const distinct = (rows: readonly FactRow[], side: "firm" | "client") => [...new Map(rows.flatMap((r) => (r[side] ? [[r[side].id, r[side]] as const] : []))).values()];

/** An outside firm's pay, as the firm reported it. On a client's panel the client is the payer; on a firm's panel a client is named only when one non-subcontract client paid it all. */
function paidSentence(subject: SubjectKind, name: string, income: readonly FactRow[]): string {
  const total = usd(sum(income).total);
  const months = sp(when(income));
  if (subject === "client") {
    const firms = distinct(income, "firm");
    return firms.length === 1
      ? `${firms[0]?.name}, a lobbying firm, reported that ${name} paid it ${total} for lobbying${months}.`
      : `${count(firms.length, "lobbying firm")} reported that ${name} paid them ${total} in total for lobbying${months}.`;
  }
  const clients = distinct(income, "client");
  const named = clients.length === 1 && !income.some((r) => r.onBehalfOf);
  return named
    ? `${name}, a lobbying firm, reported that ${clients[0]?.name} paid it ${total} for lobbying${months}.`
    : `${name}, a lobbying firm, reported being paid ${total} by ${count(clients.length, "client")} for lobbying${months}.`;
}

/** "On behalf of" amounts kept out of a client's total (decision 012): said once, with no payer named. */
function subcontractSentence(rows: readonly FactRow[], f: Facts, after: boolean): string {
  if (!f.subcontracts) return "";
  const refs = new Set(f.subcontracts.refs);
  const firms = distinct(rows.filter((r) => refs.has(r.ref)), "firm").length;
  const by = firms === 1 ? "a firm" : `${firms} firms`;
  return ` ${after ? "Another " : ""}${usd(f.subcontracts.total)} was reported by ${by} hired through another firm; it is not added in, so no dollar is counted twice.`;
}

/** In-house: the filing marks it (client_self_select); a row without the mark falls back to the filer and client names. */
export const ownFiling = (r: FactRow): boolean => r.selfFiled ?? (r.firm !== null && r.client !== null && r.firm.name.toUpperCase() === r.client.name.toUpperCase());

/**
 * Expenses as their filer reported them, one sentence per filer (review I1): the registrant files, so the registrant is
 * named. Its own spending reads "on its own lobbying"; an affiliate filing for a client names the client as the client.
 */
function spentSentences(spent: readonly FactRow[]): string[] {
  const groups = new Map<string, FactRow[]>();
  for (const r of spent) {
    const k = `${r.firm?.id ?? "?"}|${ownFiling(r)}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.values()].map((g) => {
    const filer = g[0]?.firm?.name ?? "The filer";
    const head = `${filer} reported spending ${usd(sum(g).total)}`;
    if (ownFiling(g[0] as FactRow)) return `${head} on its own lobbying${sp(when(g))}.`;
    const clients = distinct(g, "client");
    const on = g.length === 1 ? "a form that names" : `${count(g.length, "form")} that name`;
    const who = clients.length === 1 ? `${clients[0]?.name} as the client` : count(clients.length, "client");
    return `${head} on lobbying${sp(when(g))}, on ${on} ${who}.`;
  });
}

/**
 * Reports on the counted side that give no figure (review M1): a report under $5,000 carries none, so the total may be
 * higher. A registration or a report of no activity has no amount to give and is not counted as missing.
 */
function missingSentence(subject: SubjectKind, rows: readonly FactRow[]): string {
  const n = rows.filter((r) => r.amountUsd === null && !r.noActivity && /^(Report|Amendment)$/.test(r.typeWords) && (countsSubcontracts(subject) || !r.onBehalfOf)).length;
  return n === 0 ? "" : ` ${n} of the forms ${n === 1 ? "gives" : "give"} no dollar amount, so the total may be higher.`;
}

function moneySentences(subject: "client" | "registrant", name: string, rows: readonly FactRow[], f: Facts): string {
  const money = countedRows(rows, subject);
  const income = money.filter((r) => r.amountKind === "income");
  const spent = money.filter((r) => r.amountKind === "expenses");
  const parts = [
    ...(income.length > 0 ? [paidSentence(subject, name, income)] : []),
    ...spentSentences(spent),
  ];
  if (parts.length > 0) return parts.join(" ") + missingSentence(subject, rows) + subcontractSentence(rows, f, true);
  const months = sp(when(rows));
  const lead = subject === "client" ? `${name} is named on ${forms(f.filings.count)}${months}` : `${name} filed ${forms(f.filings.count)}${months}`;
  return f.subcontracts ? `${lead}.${subcontractSentence(rows, f, false)}` : `${lead}, and none gives a dollar amount.`;
}

/** The summary for a client, firm, lobbyist or bill panel, from that panel's rows and facts. `name` is the panel's title. */
export function summarySentence(subject: SubjectKind, name: string, rows: readonly FactRow[], f: Facts): string {
  let s: string;
  if (subject === "lobbyist") {
    // No dollars: a firm's whole-filing pay must not read as a person's money (Task 22 fix 2).
    const firms = distinct(rows, "firm");
    const by = firms.length === 1 ? (firms[0]?.name as string) : count(firms.length, "lobbying firm");
    const months = when(rows);
    s = `${name} is listed as a lobbyist on ${forms(f.filings.count)} filed by ${by}${months ? `, for work ${months}` : ""}.`;
  } else if (subject === "bill") {
    // No dollars: a filing's amount covers all its issues, never this bill alone. The count is of filed client ids, and one
    // organization has an id per firm it hires (review I3), so the sentence says how it counts.
    const orgs = f.clients > 0 ? `${count(f.clients, "organization")} lobbied on ${name}` : `${name} is named`;
    const how = f.clients > 1 ? " They are counted by the ID number on each form, so one that hired two firms counts twice." : "";
    s = `${orgs}, on ${forms(f.filings.count)}${when(rows) ? `, ${when(rows)}` : ""}.${how}`;
  } else {
    s = moneySentences(subject, name, rows, f);
  }
  if (!f.cut) return s;
  const { shown, total, kept } = f.cut;
  return kept === undefined ? `${s} This counts only the ${shown} most recent of ${forms(total)}.` : `${s} This counts only ${kept} of the ${shown} most recent of ${forms(total)}.`;
}

/** The parts of a Congress.gov bill record the bill line reads (lib/sources/congress.ts CongressBill). */
export type BillFacts = {
  readonly congress: number;
  readonly type: string;
  readonly number: string;
  readonly title: string;
  readonly latestAction: { readonly actionDate: string; readonly text: string } | null;
  readonly actions: readonly { readonly text: string }[];
};

const BILL_PREFIX: Readonly<Record<string, string>> = { S: "S.", HR: "H.R.", SJRES: "S.J.Res.", HJRES: "H.J.Res.", SRES: "S.Res.", HRES: "H.Res.", SCONRES: "S.Con.Res.", HCONRES: "H.Con.Res." };
/** Latest actions that leave a bill before any vote: introduced, referred, reported by a committee, placed on a calendar. */
/** "S. 1367", "H.R. 2794": a bill's number as Congress.gov writes it, from its type ("s", "HR", ...) and number. */
export const billNumberLabel = (type: string, number: string): string => `${BILL_PREFIX[type.toUpperCase()] ?? type.toUpperCase()} ${number}`;
const NOT_PASSED = /^(Introduced in|Read twice and referred|Referred to|Committee on .*(Reported|Ordered to be reported)|Reported by|Placed on .*Calendar)/i;
const PASSED_OR_LAW = /\b(passed|agreed to|became public law|signed by|enacted|vetoed|presented to (the )?president)\b/i;
const ordinal = (n: number): string => `${n}${[11, 12, 13].includes(n % 100) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;

/** The day a Congress ends: the Nth Congress meets for two years from January 3 of 1789 + 2(N - 1). */
export const congressEnds = (congress: number): string => `${1789 + 2 * congress}-01-03`;

/**
 * "S. 1367 is a bill in the 119th Congress titled "…". A proposed law. Not passed yet." The status only when the record
 * settles it, and "yet" only while that Congress is in session (review I4): `today` is YYYY-MM-DD, the day the record was read.
 */
/** What the measure is: a simple or concurrent resolution is not a proposed law, so it never gets "A proposed law". */
const KIND: Readonly<Record<string, string>> = { sjres: "a joint resolution", hjres: "a joint resolution", sres: "a resolution", hres: "a resolution", sconres: "a concurrent resolution", hconres: "a concurrent resolution" };
const NOT_A_LAW = new Set(["sres", "hres", "sconres", "hconres"]);
export const measureKind = (type: string): string => KIND[type.toLowerCase()] ?? "a bill";

export function billLine(b: BillFacts, today: string): string {
  const type = b.type.toLowerCase();
  const end = /[.?!]$/.test(b.title) ? "" : "."; // a title that ends in a full stop keeps its own
  const head = `${billNumberLabel(b.type, b.number)} is ${measureKind(type)} in the ${ordinal(b.congress)} Congress titled "${b.title}"${end}`;
  if (NOT_A_LAW.has(type)) return head;
  const latest = b.latestAction?.text ?? "";
  const notPassed = NOT_PASSED.test(latest) && !PASSED_OR_LAW.test(latest) && !b.actions.some((a) => PASSED_OR_LAW.test(a.text));
  if (!notPassed) return head;
  return today < congressEnds(b.congress) ? `${head} A proposed law. Not passed yet.` : `${head} It did not pass before the ${ordinal(b.congress)} Congress ended.`;
}
