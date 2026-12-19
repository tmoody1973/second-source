// The panel's figure statements (decision 021), written by the server from panelFacts so the model cannot put a different
// number on screen. They stream before the model's first token, with a provisional Panel root in the recipe's order; the
// model's own `root = Panel(...)` then replaces that root and may reorder, but a StatTile or Bars it writes is dropped and a
// statement it writes under one of these names is replaced by the server's (lib/ask/leads.ts vetPanelStatement).
import { kindOfPrefix, parseNodeId } from "@/lib/domain";
import { easternDay } from "@/lib/eastern-day";
import { billTimelineProps, type BillTimelineProps } from "@/lib/openui/bill-schema";
import { committeeBoardProps, type CommitteeBoardProps } from "@/lib/openui/committee-board-schema";
import { literal } from "@/lib/openui/literal";
import { memberProfile, type MemberProfileProps } from "@/lib/openui/member-schema";
import { NODE_KIND_DEFAULTS } from "@/lib/openui/prompts";
import { billLine, summarySentence, type BillFacts } from "@/lib/plain/summary";
import { countsSubcontracts, panelFacts, type FactRow, type Facts, type PartyTotal, type SubjectKind } from "./facts";
import { billLabel, ordinal, parseBillId } from "@/lib/sources/lda";

export type PanelFigures = {
  /** Statements in stream order, the provisional root last. */
  readonly text: string;
  /** The same statements as the model is shown them: the bill card without its member cards, which it only lists by name. */
  readonly modelText: string;
  /** Every statement but the root, by name: what the model may reference and never rewrite. */
  readonly byName: ReadonlyMap<string, string>;
  /** The provisional root's children, in the recipe's order. */
  readonly order: readonly string[];
  readonly facts: Facts;
};

const MAX_BARS = 10;
const MAX_ROWS = 12;
const AMOUNT_NOTE = "whole filing, all issues";

const usd = (n: number): string => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
/** An argument already written as OpenUI Lang (a nested component call), passed through as is. */
class Lang {
  constructor(readonly text: string) {}
}
const argsOf = (args: readonly unknown[]): string => {
  const last = args.findLastIndex((a) => a !== undefined);
  return args.slice(0, last + 1).map((a) => (a === undefined ? "null" : a instanceof Lang ? a.text : literal(a))).join(", ");
};
const call = (name: string, component: string, args: readonly unknown[]): string => `${name} = ${component}(${argsOf(args)})`;
/** A list of statement references, written bare (lang-core reads `[a, b]` as references to a and b). */
const refs = (names: readonly string[]): string => `[${names.join(", ")}]`;
const section = (name: string, title: string, subtitle: string, children: readonly string[], columns?: 2): string =>
  `${name} = Section(${literal(title)}, ${literal(subtitle)}, ${refs(children)}${columns ? `, ${columns}` : ""})`;

const SUBJECT: Readonly<Record<string, SubjectKind>> = { registrant: "registrant", client: "client", lobbyist: "lobbyist", bill: "bill" };

function billTitle(identifier: string, withCongress = true): string {
  const b = parseBillId(identifier);
  if (!b) return identifier.toUpperCase();
  return withCongress ? `${billLabel(b)} (${ordinal(b.congress)} Congress)` : billLabel(b);
}

function titleOf(subject: SubjectKind, identifier: string, rows: readonly FactRow[]): string {
  const id = Number(identifier);
  if (subject === "bill") return billTitle(identifier);
  if (subject === "registrant") return rows.find((r) => r.firm?.id === id)?.firm?.name ?? identifier;
  if (subject === "client") return rows.find((r) => r.client?.id === id)?.client?.name ?? identifier;
  return rows.flatMap((r) => r.lobbyists).find((l) => l.id === id)?.name ?? identifier;
}

/** The node's name as its filings give it (a bill: its number and Congress); null when the rows do not name it. */
export function subjectTitle(nodeId: string, rows: readonly FactRow[]): string | null {
  const p = parseNodeId(nodeId);
  const subject = p ? SUBJECT[p.kind] : undefined;
  if (!p || !subject) return null;
  const t = titleOf(subject, p.identifier, rows);
  return subject === "bill" || t !== p.identifier ? t : null;
}

const cutLine = (f: Facts): string => {
  if (!f.cut) return "";
  const { shown, total, kept } = f.cut;
  return kept === undefined
    ? ` These are the ${shown} most recent of ${total} filings on record; every figure covers those ${shown} only.`
    : ` Counted from ${kept} of the ${shown} most recent filings; ${total} are on record.`;
};

function tiles(f: Facts, partyTile: readonly ("clients" | "firms")[], withDollars: boolean): string[] {
  const out: string[] = [];
  out.push(call("fig_filings", "StatTile", [f.filings.count, "filings", "Filings in these records", undefined, [...f.filings.refs], f.span ? `Posted ${f.span.from} to ${f.span.to}` : "No posting dates filed"]));
  for (const p of partyTile) {
    const n = p === "clients" ? f.clients : f.firms;
    out.push(call(`fig_${p}`, "StatTile", [n, p === "clients" ? (n === 1 ? "client" : "clients") : n === 1 ? "firm" : "firms", p === "clients" ? "Distinct clients, by filed client id" : "Distinct lobbying firms, by filed registrant id", undefined, [...f.filings.refs]]));
  }
  if (withDollars && f.dollars) {
    const subs = f.subcontracts ? `; ${usd(f.subcontracts.total)} filed "on behalf of" another firm is not in this total` : "";
    const rep = f.repeats;
    const repeats = !rep ? "" : rep.groups === 1
      ? `; ${rep.filings} filings report the same amount for the same client and quarter; counted once`
      : `; ${rep.filings} filings, in ${rep.groups} sets, report the same amount for the same client and quarter; each counted once`;
    out.push(call("fig_dollars", "StatTile", [f.dollars.total, "USD", "Reported income and expenses", undefined, [...f.dollars.refs], `${plural(f.dollars.reports, "report")}, ${AMOUNT_NOTE}; an amendment replaces the report it corrects${repeats}${subs}`]));
  }
  if (f.latest) out.push(call("fig_latest", "StatTile", [f.latest.date, "", "Latest filing posted", f.latest.ref]));
  return out;
}

function moneyBars(name: string, parties: readonly PartyTotal[]): { stmt: string; shown: number; of: number } | null {
  const paid = parties.filter((p) => p.total !== null);
  if (paid.length === 0) return null;
  const top = paid.slice(0, MAX_BARS);
  const bars = top.map((p) => ({ label: p.name, value: p.total as number, sourceRefs: [...p.refs], note: plural(p.filings, "filing") }));
  return { stmt: call(name, "Bars", [`reported income or expenses, ${AMOUNT_NOTE}`, "USD", bars]), shown: top.length, of: paid.length };
}

const badgesOf = (r: FactRow, flagSubcontract: boolean, repeat: boolean): string[] => [
  r.period ?? String(r.year),
  r.typeWords,
  ...(r.noActivity ? ["No activity"] : []),
  ...(r.onBehalfOf && flagSubcontract ? ["On behalf of"] : []),
  ...(repeat ? ["Same amount as another filing"] : []),
];

function reportsLedger(rows: readonly FactRow[], subject: SubjectKind, f: Facts): { stmt: string; shown: number; of: number } | null {
  const extra = new Set(f.repeats?.extra ?? []);
  const money = rows.filter((r) => r.amountUsd !== null).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.ref.localeCompare(b.ref));
  if (money.length === 0) return null;
  const keepOut = !countsSubcontracts(subject);
  const shown = money.slice(0, MAX_ROWS).map((r) => ({
    date: r.date ?? "no date filed",
    from: r.firm?.name ?? "no firm filed",
    to: r.client?.name ?? "no client filed",
    amountUsd: r.amountUsd as number,
    amountLabel: `${r.amountKind ?? "amount"}, ${AMOUNT_NOTE}`,
    ...(keepOut && r.onBehalfOf ? { onBehalfOf: true } : {}),
    sourceRef: r.ref,
    badges: badgesOf(r, true, extra.has(r.ref)),
  }));
  return { stmt: call("ledger_reports", "Ledger", [shown]), shown: shown.length, of: money.length };
}

function filingsTimeline(rows: readonly FactRow[], all: boolean): { stmt: string; shown: number; of: number } | null {
  const picked = rows.filter((r) => r.date !== null && (all || r.amountUsd === null)).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.ref.localeCompare(b.ref));
  if (picked.length === 0) return null;
  const events = picked.slice(0, MAX_ROWS).map((r) => ({
    date: r.date as string,
    label: `${r.period ? `${r.period} ` : ""}${r.typeWords.toLowerCase()}: ${r.client?.name ?? "no client filed"}, filed by ${r.firm?.name ?? "no firm filed"}`,
    kind: "filing",
    sourceRef: r.ref,
  }));
  return { stmt: call("timeline_filings", "Timeline", [events]), shown: events.length, of: picked.length };
}

function careerLine(rows: readonly FactRow[], lobbyistId: number): string | null {
  const byFirm = new Map<number, FactRow[]>();
  for (const r of rows) if (r.firm && r.lobbyists.some((l) => l.id === lobbyistId)) byFirm.set(r.firm.id, [...(byFirm.get(r.firm.id) ?? []), r]);
  if (byFirm.size === 0) return null;
  const posts = [...byFirm.values()].map((g) => {
    const dated = g.filter((r) => r.date !== null).sort((a, b) => (a.date as string).localeCompare(b.date as string));
    const latest = dated[dated.length - 1] ?? g[0];
    return { title: `Listed as a lobbyist on ${plural(g.length, "filing")}`, employer: g[0]?.firm?.name ?? "", from: dated[0]?.date ?? undefined, to: latest?.date ?? undefined, sourceRef: (latest as FactRow).ref };
  });
  return call("career", "CareerLine", [posts]);
}

const of = (x: { shown: number; of: number }, what: string): string => (x.shown < x.of ? `The ${x.shown} most recent of ${x.of} ${what}.` : "");

/** Everyone's panel (Task 31): the code-written summary first, and a bill's line from its Congress.gov record when the app holds it. */
export type PlainOptions = {
  readonly plain: boolean;
  readonly bill?: BillFacts | null;
  /** YYYY-MM-DD; today when absent. */
  readonly today?: string;
  /** The dials leave some filings out (review M2): the summary starts "In the forms shown:". */
  readonly filtered?: boolean;
};

/** The bill card's props as positional arguments, in the schema's key order (OpenUI Lang reads them by position). */
const CARD_KEYS = Object.keys(billTimelineProps.shape) as (keyof BillTimelineProps)[];
const MEMBER_KEYS = Object.keys(memberProfile.shape) as (keyof MemberProfileProps)[];
const memberCalls = (ms: readonly unknown[]): Lang => new Lang(`[${ms.map((m) => `MemberProfile(${argsOf(MEMBER_KEYS.map((k) => (m as MemberProfileProps)[k]))})`).join(", ")}]`);

const BOARD_KEYS = Object.keys(committeeBoardProps.shape) as (keyof CommitteeBoardProps)[];
/** `committee_board = CommitteeBoard(...)`: the committee board, every prop in the schema's order, checked against the schema first. */
export function committeeBoardStatement(props: CommitteeBoardProps): string {
  const board = committeeBoardProps.parse(props);
  return `${call("committee_board", "CommitteeBoard", BOARD_KEYS.map((k) => board[k]))}\n`;
}

/** `bill_card = BillTimeline(...)`, with a MemberProfile per sponsor and co-sponsor (the tap panel and a bill question's first answer). */
export const billCardStatement = (card: BillTimelineProps): string =>
  call("bill_card", "BillTimeline", CARD_KEYS.map((k) => (k === "members" && card.members ? memberCalls(card.members) : card[k])));

/**
 * The figure statements for a client, registrant, lobbyist or bill node; null for any other kind (no recipe).
 * `card`: a bill's card (lib/bill/card.ts), written first as `bill_card = BillTimeline(...)`; it takes the bill line's place.
 */
export function panelFigures(nodeId: string, rows: readonly FactRow[], cut: Facts["cut"] = null, plain?: PlainOptions, card?: BillTimelineProps | null): PanelFigures | null {
  const p = parseNodeId(nodeId);
  const subject = p ? SUBJECT[p.kind] : undefined;
  if (!p || !subject || rows.length === 0) return null;
  const f = panelFacts(rows, subject, cut);
  const stmts: string[] = [];
  const order: string[] = [];
  const add = (name: string, lines: readonly string[]) => {
    stmts.push(...lines);
    order.push(name);
  };

  const withCard = subject === "bill" && card ? card : null;
  if (withCard) add("bill_card", [billCardStatement(withCard)]);
  if (plain?.plain) {
    const name = subject === "bill" ? billTitle(p.identifier, false) : titleOf(subject, p.identifier, rows);
    add("summary", [call("summary", "TextBlock", [`${plain.filtered ? "In the forms shown: " : ""}${summarySentence(subject, name, rows, f)}`])]);
    if (subject === "bill" && plain.bill && !withCard) add("bill_line", [call("bill_line", "TextBlock", [billLine(plain.bill, plain.today ?? easternDay())])]);
  }

  if (subject === "lobbyist") {
    const career = careerLine(rows, Number(p.identifier));
    if (career) add("sec_career", [career, section("sec_career", "Career, as listed on filings", "Each firm whose filings list this lobbyist, first to latest filing", ["career"])]);
  }

  const partyTiles = subject === "client" ? (["firms"] as const) : subject === "registrant" ? (["clients"] as const) : (["clients", "firms"] as const);
  // A lobbyist gets no dollar figure: a firm's whole-filing income must not read as a person's money (Task 22 fix 2).
  const tileStmts = tiles(f, partyTiles, subject !== "bill" && subject !== "lobbyist");
  const tileNames = tileStmts.map((s) => s.slice(0, s.indexOf(" =")));
  add("sec_figures", [...tileStmts, section("sec_figures", "Figures", `Counted by the app from the filings, never by the model.${cutLine(f)}`, tileNames, 2)]);

  if (subject === "bill" || subject === "lobbyist") {
    const bill = subject === "bill";
    const who = f.byClient.slice(0, MAX_BARS).map((c) => ({ label: c.name, value: c.filings, sourceRefs: [...c.refs] }));
    const more = f.byClient.length > MAX_BARS ? ` The first ${MAX_BARS} of ${f.byClient.length} clients.` : "";
    add("sec_who", [
      call("bars_who", "Bars", [bill ? "filings that name this bill" : "filings that list this lobbyist", "filings", who]),
      bill
        ? section("sec_who", "Who lobbied on it", `Clients whose filings name this bill, by filed client id and number of filings.${more}`, ["bars_who"])
        : section("sec_who", "Clients on these filings", `By filed client id and number of filings that list this lobbyist.${more}`, ["bars_who"]),
    ]);
    const tl = filingsTimeline(rows, true);
    if (tl) add("sec_filings", [tl.stmt, bill
      ? section("sec_filings", "Filings that name it", `Newest first. Amounts on these filings cover all issues, not this bill alone. ${of(tl, "filings")}`.trim(), ["timeline_filings"])
      : section("sec_filings", "Filings that list this lobbyist", `Newest first. ${of(tl, "filings")}`.trim(), ["timeline_filings"])]);
  } else {
    const parties = moneyBars("bars_parties", subject === "client" ? f.byFirm : f.byClient);
    const who = subject === "client" ? "firm" : "client";
    if (parties) add("sec_parties", [parties.stmt, section("sec_parties", `Reported dollars by ${who}`, `Each bar adds up that ${who}'s reports and opens them.${parties.shown < parties.of ? ` The top ${parties.shown} of ${parties.of} ${who}s with an amount.` : ""}`, ["bars_parties"])]);
    if (f.byPeriod.length > 0) {
      const bars = f.byPeriod.map((q) => ({ label: q.label, value: q.total, sourceRefs: [...q.refs], note: plural(q.refs.length, "report") }));
      add("sec_quarters", [call("bars_quarters", "Bars", [`reported income or expenses, ${AMOUNT_NOTE}`, "USD", bars]), section("sec_quarters", "Reported dollars by quarter", "Each quarter's reports added up; an amendment replaces the report it corrects.", ["bars_quarters"])]);
    }
    const ledger = reportsLedger(rows, subject, f);
    if (ledger) add("sec_reports", [ledger.stmt, section("sec_reports", "Reports with an amount", `One row per filing, newest first. ${of(ledger, "reports")}`.trim(), ["ledger_reports"])]);
    const tl = filingsTimeline(rows, false);
    if (tl) add("sec_filings", [tl.stmt, section("sec_filings", "Filings with no amount", `Registrations and reports that give no figure, newest first. ${of(tl, "filings")}`.trim(), ["timeline_filings"])]);
  }

  const tag = NODE_KIND_DEFAULTS.find((d) => d.kind === kindOfPrefix(p.kind))?.tag;
  const root = `root = Panel(${literal(titleOf(subject, p.identifier, rows))}, ${refs(order)}${tag ? `, ${literal(tag)}` : ""})`;
  const byName = new Map(stmts.map((s) => [s.slice(0, s.indexOf(" =")), `${s}\n`]));
  const text = [...stmts, root].map((s) => `${s}\n`).join("");
  const short = withCard ? `${call("bill_card", "BillTimeline", CARD_KEYS.map((k) => (k === "members" ? undefined : withCard[k])))}\n` : null;
  return { text, modelText: short ? text.replace(byName.get("bill_card")!, () => short) : text, byName, order, facts: f };
}
