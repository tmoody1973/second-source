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
import { isBuilt, type Person } from "./persons-core";

export type PromptKind = "first_answer" | "panel" | "tap_map";

const PREAMBLE = "You are Second Source, a map of public money-in-politics records. Output only OpenUI Lang, no prose.";

// ---- Rules shared by every prompt that draws on the map ----
const MAP_RULES: readonly string[] = [
  "Every MapNode id is a filed identifier with a type prefix, copied from the records in the user message: client:<lda client id>, registrant:<lda registrant id>, lobbyist:<lda lobbyist id>, bill:<s, hr, sjres or hjres, then the number>-<congress> in lower case (for example bill:s1367-119). Use no other prefix. Never a nickname, never an id you made up.",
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
  'A record ref is typed: lda:<filing_uuid>, never a bare uuid. A FilingCard takes that ref first, then its parts, and no title: FilingCard("lda:<filing_uuid>", [{label: "<label>", value: "<value>"}]). Each part is an object, not a call.',
  'Amounts say what they are: "whole filing, all issues"; income when an outside firm is paid, expenses when a company lobbies in-house. A row that reads "on behalf of" or "OBO" is marked onBehalfOf and stays out of every total.',
];

const REPORTER_LEAD_RULE =
  "Never write a LeadCard or CheckSteps of your own. Render a LeadCard or CheckSteps only for leads supplied in the records, copying their ids and check questions exactly.";
const BROADCAST_LEAD_RULE = "Never write a lead: leads are not shown on this screen.";
const BROADCAST_RULE = "This screen is read from across a room: few blocks (at most 4 in a Panel), one idea each, the figure first.";

// ---- The default screen by node kind (docs/COMPONENTS.md, "Default screen by node kind") ----
// Only components this library has are named; StatementVsMoney, MoneyFlow and FilingDiff are not built yet.
type KindDefault = { readonly kind: NodeKind; readonly tag: string; readonly screen: string };
export const NODE_KIND_DEFAULTS: readonly KindDefault[] = [
  { kind: "organization", tag: "Organization", screen: "StatTiles, a Ledger of the filings that pay for lobbying, lobbying by quarter in a Timeline, a PeerComparison" },
  { kind: "member", tag: "Member of Congress", screen: "a MemberCard, a Ledger of donors, a vote Timeline" },
  { kind: "lobbyist", tag: "Lobbyist", screen: "a CareerLine, the client list, the lobbyist's own donations in a Ledger" },
  { kind: "lobbying_firm", tag: "Lobbying firm", screen: "the client list, income by quarter in a Ledger, a PeerComparison" },
  { kind: "committee", tag: "Committee", screen: "the member list, the bills referred, a Timeline of actions" },
  { kind: "bill", tag: "Bill", screen: "a Timeline of actions and votes, the sponsors, the organizations that lobbied on it" },
];

const defaultsRule = (): string =>
  [
    'Compose the Panel for the kind of node selected, and set its tag to the kind in words. Defaults, which the question can change ("was the timing unusual?" leads with a Timeline; "how does this compare?" leads with a PeerComparison):',
    ...NODE_KIND_DEFAULTS.map((d) => `- ${d.tag} (tag "${d.tag}"): ${d.screen}.`),
  ].join("\n");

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

/** A worked panel: one fact and the filing behind it, with the typed ref and part objects a FilingCard takes. */
export const PANEL_EXAMPLE = [
  'root = Panel("DLA PIPER LLP (US)", [t1, f1], "Lobbying firm")',
  't1 = TextBlock("A registration posted 2026-01-15 lists FANUC AMERICA CORPORATION as a client of DLA PIPER LLP (US).")',
  `f1 = FilingCard("${FILING}", [{label: "Posted", value: "2026-01-15"}, {label: "Client", value: "FANUC AMERICA CORPORATION"}, {label: "Filing type", value: "Registration"}])`,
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
  p === "broadcast" ? BROADCAST_LEAD_RULE : REPORTER_LEAD_RULE,
  ...(p === "broadcast" ? [BROADCAST_RULE] : []),
  "The Panel summarises what the map shows for the question, in records-and-dates words, with each fact carrying its record.",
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
  defaultsRule(),
];

const build = (lib: Library, rules: readonly string[], examples: readonly string[]): string =>
  lib.prompt({ preamble: PREAMBLE, additionalRules: [...rules], examples: [...examples] });

/** The system prompt for one kind of request and one person. Student, advocacy and company get the reporter's (not built yet). */
export function promptFor(kind: PromptKind, p: Person): string {
  const person: Person = isBuilt(p) ? p : "reporter";
  if (kind === "tap_map") return build(libraryForPrompt(person, "map"), TAP_MAP_RULES, [TAP_MAP_EXAMPLE]);
  if (kind === "panel") return build(libraryForPrompt(person, "panel"), panelRules(person), [PANEL_EXAMPLE]);
  return build(libraryForPrompt(person, "full"), FIRST_ANSWER_RULES(person), [FIRST_ANSWER_EXAMPLE]);
}
