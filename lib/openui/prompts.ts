// The system prompts the model receives. generateSystemPrompt (via library.prompt) writes the component signatures;
// the rules below say what to do with them. The rules list is ported from scripts/phase0/mdl/library.mjs (`rules`) and the
// tap text from scripts/phase0/mdl/tap.mjs (NODES_ONLY), UPDATED for Phase 1 (decision 019): typed filed ids, lda:<filing_uuid>
// record refs, the server sets the tier, leads come only from the app's hunts.
//
// What these prompts teach is exactly what lib/map/check-stream.ts accepts. tests/unit/openui/prompts.test.ts runs the
// example lines shown here through checkStream, so the prompt and the checker cannot drift apart unnoticed.
import type { Library } from "@openuidev/lang-core";
import { relationshipLabel, type NodeKind } from "@/lib/domain";
import { MAX_NEW_NODES_RULE, MAX_TAP_NODES_RULE } from "./caps";
import { libraryForPrompt } from "./prompt-library";
import { isBuilt, plainFor, type Person } from "./persons-core";

export type PromptKind = "first_answer" | "panel" | "tap_map";

const PREAMBLE = "You are Second Source, a map of public money-in-politics records. Output only OpenUI Lang, no prose.";

// ---- Rules shared by every prompt that draws on the map ----
const MAP_RULES: readonly string[] = [
  "Every MapNode id is a filed identifier with a type prefix, copied from the records in the user message: client:<lda client id>, registrant:<lda registrant id>, lobbyist:<lda lobbyist id>, bill:<s, hr, sjres, hjres, sres, hres, sconres or hconres, then the number>-<congress> in lower case (for example bill:s1367-119). Use no other prefix. Never a nickname, never an id you made up.",
  'Write kind "organization" for a client, "lobbying_firm" for a registrant, "lobbyist" for a lobbyist and "bill" for a bill. Never write a MapNode with kind "lead": leads come from the app\'s hunts, with their checks.',
  `A MapLink recordRef is lda:<filing_uuid>, the filing_uuid of a filing in the records in the user message. Write tier "tentative" on every MapNode and MapLink: the server checks that the filing shows both ends, sets the real tier, and a line is solid only when it does.`,
  `On a lobbying filing the only relationships are: hired (the lobbying firm, then its client), lobbied_on (the firm or the client, then the bill), lists_lobbyist (the firm or the client, then the lobbyist). Write no other relationship. The app words them "${relationshipLabel("hired")}", "${relationshipLabel("lobbied_on")}" and "${relationshipLabel("lists_lobbyist")}".`,
  'Records and dates only: say "lobbied on", never "for" or "against", and never state or imply motive, intent or wrongdoing.',
  "Never invent a record, name, amount, date or id.",
  "Names never merge on a name match alone: two records are one node only when they share a filed identifier. Two ids that look alike stay two nodes.",
];

// ---- Rules for anything the person reads in the side panel ----
const PANEL_RULES: readonly string[] = [
  "Every figure and every fact carries the record behind it as a sourceRef (lda:<filing_uuid>, copied from the records). A fact with no record is not written.",
  'If the records hold nothing for the subject, write NoRecords("<subject>", "<source>") and nothing else for it, and draw no links. If a source did not answer, write CouldNotCheck, never NoRecords.',
  'A record ref is typed: lda:<filing_uuid>, never a bare uuid. A FilingCard takes that ref first, then its parts, then a title saying the filing in words: FilingCard("lda:<filing_uuid>", [{label: "<label>", value: "<value>"}], "<period> <filing type>: <client>"). Each part is an object, not a call.',
  'Amounts say what they are: "whole filing, all issues"; income when an outside firm is paid, expenses when a company lobbies in-house. A row that reads "on behalf of" or "OBO" is marked onBehalfOf and stays out of every total.',
];

const REPORTER_LEAD_RULE =
  "Never write a LeadCard or CheckSteps of your own. Render a LeadCard or CheckSteps only for leads supplied in the records, copying their ids and check questions exactly.";
const BROADCAST_LEAD_RULE = "Never write a lead: leads are not shown on this screen.";
const BROADCAST_RULE = "This screen is read from across a room: few blocks (at most 4 in a Panel), one idea each, the figure first.";

// ---- Everyone (Task 31): the reporter's screen in plain English for a reader with no politics background ----
const PLAIN_RULE =
  'PLAIN ENGLISH: this screen is for someone with no politics background. In every TextBlock, title and FilingCard title you write, use short sentences, one idea each, in everyday words. Say "lobbying firm", never "registrant"; "the organization that hired them", never "client"; "paid to the firm" for income and "spent on its own lobbying" for expenses. Write months, never quarter codes: "July to September 2026", not "Q3 2026". Define any other official term in the same sentence, or leave it out. Still records and dates only: "lobbied on", never "for" or "against", never "to influence", and no motive.';
const PLAIN_PANEL_RULE =
  "The app also writes summary = TextBlock(...), one plain sentence on what the filings show, and for a bill bill_line = TextBlock(...), its number, title and status. Keep summary first in your root = Panel(...) list (after bill_card on a bill), then bill_line when the app wrote it; never write either again.";
const plainRules = (p: Person, panel: boolean): string[] => (plainFor(p) ? [PLAIN_RULE, ...(panel ? [PLAIN_PANEL_RULE] : [])] : []);

// ---- The default screen by node kind (docs/COMPONENTS.md, "Default screen by node kind"; decision 021) ----
// For a client, firm, lobbyist or bill the app writes the figures and tables itself (lib/panel/statements.ts) and the recipe
// names them; the model orders them and adds the Sources. Only components this library has are named.
type KindDefault = { readonly kind: NodeKind; readonly tag: string; readonly screen: string };
export const NODE_KIND_DEFAULTS: readonly KindDefault[] = [
  { kind: "organization", tag: "Organization", screen: "sec_figures, sec_parties (reported dollars by firm), sec_reports, sec_quarters, sec_filings, then Sources" },
  { kind: "member", tag: "Member of Congress", screen: "a MemberCard, a Ledger of donors, a vote Timeline" },
  { kind: "lobbyist", tag: "Lobbyist", screen: "sec_career, sec_figures, sec_who (the clients on those filings), sec_filings, then Sources; no dollar figure under a person's name" },
  { kind: "lobbying_firm", tag: "Lobbying firm", screen: "sec_figures, sec_parties (reported dollars by client), sec_quarters, sec_reports, sec_filings, then Sources" },
  { kind: "committee", tag: "Committee", screen: "the member list, the bills referred, a Timeline of actions" },
  { kind: "bill", tag: "Bill", screen: "sec_figures, sec_filings (the filings that name it), sec_who (who lobbied on it), then Sources" },
];

const defaultsRule = (): string =>
  [
    'Compose the Panel for the kind of node selected, and set its tag to the kind in words. Defaults, which the question can change ("was the timing unusual?" leads with the filings in order; "who paid the most?" leads with sec_parties). Leave out any name the app did not write:',
    ...NODE_KIND_DEFAULTS.map((d) => `- ${d.tag} (tag "${d.tag}"): ${d.screen}.`),
  ].join("\n");

const FIGURES_RULES: readonly string[] = [
  "The app writes the panel's figures and tables from the filings before you answer: StatTile, Bars, Ledger, Timeline and CareerLine statements grouped in Sections (sec_figures, sec_parties, sec_quarters, sec_reports, sec_filings, sec_who, sec_career). They arrive in the user message. Your root = Panel lists them by name in the recipe's order; never write them again.",
  "Never write a StatTile or Bars, and never write an amount, count or total in a TextBlock: the figures on screen are the app's.",
  "On a bill the app also writes bill_card, the bill card: Congress's summary, its sponsors and where it is in the process. List bill_card first in your root = Panel(...); never write a BillTimeline, and never restate the bill's status or sponsors in a TextBlock.",
  "List only names that exist: a sec_ name the app did not write draws nothing. Any LeadCard you write goes in root by its own name, right after sec_figures.",
  'End with sources = Section("Sources", "The filings to open first", [...]) holding at most 3 FilingCards: the latest report, an amendment, a registration. Leave Sources out when nothing fits.',
];

// ---- Examples: real records from the saved lda.gov filings used as test fixtures (never sample names) ----
const FILING = "lda:0200656a-c22b-464c-a506-6fe1932e4dde";
const FILING_2 = "lda:2280fc65-a4cc-4736-9acb-dc61c127742a";

export const FIRST_ANSWER_EXAMPLE = [
  "root = Stack([map, panel])",
  "map = MapCanvas([n1, n2], [l1])",
  'n1 = MapNode("registrant:76855", "lobbying_firm", "DLA PIPER LLP (US)", null, "tentative")',
  'n2 = MapNode("client:70592", "organization", "FANUC AMERICA CORPORATION", null, "tentative")',
  `l1 = MapLink("registrant:76855", "client:70592", "hired", "${FILING}", "tentative", null, null, "2026-01-15")`,
  'panel = Panel("DLA PIPER LLP (US)", [t1, f1], "Lobbying firm")',
  't1 = TextBlock("A registration posted 2026-01-15 lists FANUC AMERICA CORPORATION as a client of DLA PIPER LLP (US).")',
  `f1 = FilingCard("${FILING}", [{label: "Posted", value: "2026-01-15"}, {label: "Filing type", value: "Registration"}])`,
].join("\n");

/** What the app writes for DLA PIPER LLP (US)'s four registrations (tests/unit/openui/prompts.test.ts checks it against panelFigures). */
export const PANEL_EXAMPLE_GIVEN = [
  `fig_filings = StatTile(4, "filings", "Filings in these records", null, ["${FILING}", "lda:a2bb55cd-3eec-4750-865f-9b263ebcb727", "lda:dd1167c8-bdd9-4b20-970d-a5c0523e07fc", "lda:e196497f-8d18-42a9-ae4a-186d8f0733ec"], "Posted 2026-01-15 to 2026-08-19")`,
  `fig_clients = StatTile(4, "clients", "Distinct clients, by filed client id", null, ["${FILING}", "lda:a2bb55cd-3eec-4750-865f-9b263ebcb727", "lda:dd1167c8-bdd9-4b20-970d-a5c0523e07fc", "lda:e196497f-8d18-42a9-ae4a-186d8f0733ec"])`,
  'fig_latest = StatTile("2026-08-19", "", "Latest filing posted", "lda:e196497f-8d18-42a9-ae4a-186d8f0733ec")',
  'sec_figures = Section("Figures", "Counted by the app from the filings, never by the model.", [fig_filings, fig_clients, fig_latest], 2)',
  `timeline_filings = Timeline([{date: "2026-08-19", label: "Q3 2026 registration: SICK PRODUCT & COMPETENCE CENTER AMERICAS, LLC, filed by DLA PIPER LLP (US)", kind: "filing", sourceRef: "lda:e196497f-8d18-42a9-ae4a-186d8f0733ec"}, {date: "2026-07-30", label: "Q2 2026 registration: PATH ROBOTICS, filed by DLA PIPER LLP (US)", kind: "filing", sourceRef: "lda:dd1167c8-bdd9-4b20-970d-a5c0523e07fc"}, {date: "2026-06-11", label: "Q2 2026 registration: FIVETRAN, INC., filed by DLA PIPER LLP (US)", kind: "filing", sourceRef: "lda:a2bb55cd-3eec-4750-865f-9b263ebcb727"}, {date: "2026-01-15", label: "Q1 2026 registration: FANUC AMERICA CORPORATION, filed by DLA PIPER LLP (US)", kind: "filing", sourceRef: "${FILING}"}])`,
  'sec_filings = Section("Filings with no amount", "Registrations and reports that give no figure, newest first.", [timeline_filings])',
].join("\n");

/** A worked panel: the reply to PANEL_EXAMPLE_GIVEN. It orders the app's sections and adds one source, and writes no figure. */
export const PANEL_EXAMPLE = [
  'root = Panel("DLA PIPER LLP (US)", [sec_figures, sec_filings, sources], "Lobbying firm")',
  'sources = Section("Sources", "The filings to open first", [f1])',
  `f1 = FilingCard("${FILING}", [{label: "Posted", value: "2026-01-15"}, {label: "Client", value: "FANUC AMERICA CORPORATION"}, {label: "Filing type", value: "Registration"}], "Q1 2026 registration: FANUC AMERICA CORPORATION")`,
].join("\n");

export const TAP_MAP_EXAMPLE = [
  'new1 = MapNode("lobbyist:143330", "lobbyist", "PAUL NEMETZ", null, "tentative")',
  `link1 = MapLink("lobbyist:143330", "client:71744", "lists_lobbyist", "${FILING_2}", "tentative")`,
  "map = MapCanvas([new1], [link1])",
].join("\n");

const FIRST_ANSWER_RULES = (p: Person): string[] => [
  "Write the map, then the side panel, in one reply: root = Stack([map, panel]), then the MapCanvas, its MapNodes and MapLinks, then the Panel and what is in it.",
  MAX_NEW_NODES_RULE,
  ...MAP_RULES,
  ...PANEL_RULES,
  // Rules 4 and 5 (Task 12 fix round 1): a filing missing from the records read is not a fact about an organization's conduct.
  'Say only what the records read show, with dates: "no filing in these records names the bill before <the date the records show>", never what an organization did not do, such as "it did not start lobbying this year".',
  "Never write a StatTile, Bars or PeerComparison: only the app writes figures, and one you write is dropped. Say what the filings show in a TextBlock or a FilingCard.",
  p === "broadcast" ? BROADCAST_LEAD_RULE : REPORTER_LEAD_RULE,
  ...(p === "broadcast" ? [BROADCAST_RULE] : []),
  "The Panel summarises what the map shows for the question, in records-and-dates words, with each fact carrying its record.",
  ...plainRules(p, false),
];

const TAP_MAP_RULES: readonly string[] = [
  `Output only the new MapNode and MapLink statements and the updated MapCanvas statement, ${MAX_TAP_NODES_RULE}. Write no other statement.`,
  "Nodes already on the map are referenced by their id in a MapLink's from and to; never write them again. Give every new statement a name not already used.",
  "List the new nodes and links in the MapCanvas statement; the app keeps what is already on the map.",
  ...MAP_RULES,
  "If the records hold nothing for the tapped node, write no new statements; the app then shows NoRecords for it and draws nothing.",
];

const panelRules = (p: Person): string[] => [
  "Write only the side panel for the selected node, with Panel as the root. Write no MapNode, MapLink or MapCanvas.",
  ...PANEL_RULES,
  'Records and dates only: say "lobbied on", never "for" or "against", and never state or imply motive, intent or wrongdoing. Never invent a record, name, amount, date or id.',
  "Names never merge on a name match alone: two records are one entity only when they share a filed identifier.",
  p === "broadcast" ? BROADCAST_LEAD_RULE : REPORTER_LEAD_RULE,
  ...(p === "broadcast" ? [BROADCAST_RULE] : []),
  ...FIGURES_RULES,
  defaultsRule(),
  ...plainRules(p, true),
];

const build = (lib: Library, rules: readonly string[], examples: readonly string[]): string =>
  lib.prompt({ preamble: PREAMBLE, additionalRules: [...rules], examples: [...examples] });

/** The system prompt for one kind of request and one person. Everyone gets the reporter's plus plain English; student, advocacy and company get the reporter's (not built yet). */
export function promptFor(kind: PromptKind, p: Person): string {
  const person: Person = isBuilt(p) ? p : "reporter";
  if (kind === "tap_map") return build(libraryForPrompt(person, "map"), TAP_MAP_RULES, [TAP_MAP_EXAMPLE]);
  if (kind === "panel") return build(libraryForPrompt(person, "panel"), panelRules(person), [`The app wrote:\n${PANEL_EXAMPLE_GIVEN}\nYou write:\n${PANEL_EXAMPLE}`]);
  return build(libraryForPrompt(person, "full"), FIRST_ANSWER_RULES(person), [FIRST_ANSWER_EXAMPLE]);
}
