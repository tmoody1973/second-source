// Leads in a reply (rule 6, ruling 5). A LeadCard or CheckSteps the model writes is replaced by the one the server builds from the
// saved lead and its stored checks, copying only the lead's id. An id the app's hunts never saved is dropped, with its component named.
import { parseExpression, split, tokenize, walkAST, type ASTNode } from "@openuidev/lang-core";
import { recordsOnly } from "./wording";
import type { Db } from "@/lib/db/client";
import { leadWithSteps, type LeadStep, type LeadWithSteps } from "@/lib/leads/steps";
import { inBatches } from "@/lib/sources/lda";
import type { StreamEvent } from "@/lib/stream/events";
import { literal } from "@/lib/openui/literal";
import { recordProblem } from "./panel-records";
import { BADGE_COMPONENTS, owned } from "./server-owned";

export { literal };

const LEAD_COMPONENTS = new Set(["LeadCard", "CheckSteps"]);
/** Figures the server computes (decision 021): the model never writes one of its own, in a panel or a first answer (security I3). */
const FIGURE_COMPONENTS = new Set(["StatTile", "Bars", "PeerComparison"]);
/** Components only the server writes (the bill card, the committee board): one the model writes is dropped wherever it appears. */
const SERVER_ONLY = new Set(["BillTimeline", "MemberProfile", "CommitteeBoard"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const stepLiteral = (s: LeadStep) => ({ id: s.id, question: s.question, state: s.state, settledBy: s.settledBy, resultText: s.resultText, evidenceRefs: s.evidenceRefs });

/** The statement the server stands behind: every field but the id comes from the saved lead. */
function serverStatement(name: string, component: string, l: LeadWithSteps): string {
  const steps = l.steps.map(stepLiteral);
  if (component === "CheckSteps") return `${name} = CheckSteps(${literal(l.lead.id)}, ${literal(steps)})\n`;
  const dropped = l.lead.droppedBy ? { checkId: l.lead.droppedBy.checkId, resultText: l.lead.droppedBy.resultText } : undefined;
  const args = [l.lead.id, l.lead.headline, l.lead.plainName, [...l.lead.evidenceRefs], l.lead.status, steps, ...(dropped ? [dropped] : [])];
  return `${name} = LeadCard(${args.map(literal).join(", ")})\n`;
}

type Shape = { name: string; root: ASTNode; nested: string[]; figures: string[]; serverOnly: string[]; badges: string[] };
function shapeOf(text: string): Shape | null {
  try {
    const st = split(tokenize(text))[0];
    if (!st) return null;
    const root = parseExpression(st.tokens);
    const nested: string[] = [];
    const figures: string[] = [];
    const serverOnly: string[] = [];
    const badges: string[] = [];
    walkAST(root, (n) => {
      if (n !== root && n.k === "Comp" && LEAD_COMPONENTS.has(n.name)) nested.push(n.name);
      if (n.k === "Comp" && FIGURE_COMPONENTS.has(n.name)) figures.push(n.name);
      if (n.k === "Comp" && SERVER_ONLY.has(n.name)) serverOnly.push(n.name);
      if (n.k === "Comp" && BADGE_COMPONENTS.has(n.name)) badges.push(n.name);
    });
    return { name: st.id, root, nested, figures, serverOnly, badges };
  } catch {
    return null;
  }
}

/** Server statements a panel opens with (the bill card; Everyone's summary, Task 31): the model's root keeps them first. */
export const PINNED_FIRST = ["bill_card", "summary", "bill_line"] as const;

/** An expression written back as OpenUI Lang; null for a form this does not write (the root then passes as the model wrote it). */
function langOf(n: ASTNode): string | null {
  const all = (xs: readonly ASTNode[]): string[] | null => {
    const out = xs.map(langOf);
    return out.every((x) => x !== null) ? (out as string[]) : null;
  };
  switch (n.k) {
    case "Str": case "Num": case "Bool": return JSON.stringify(n.v);
    case "Null": return "null";
    case "Ref": return n.n;
    case "Arr": { const e = all(n.els); return e && `[${e.join(", ")}]`; }
    case "Obj": {
      const vs = all(n.entries.map(([, v]) => v));
      return vs && `{${n.entries.map(([k], i) => `${/^[A-Za-z_]\w*$/.test(k) ? k : JSON.stringify(k)}: ${vs[i]}`).join(", ")}}`;
    }
    case "Comp": { const a = n.mappedProps || n.fn ? null : all(n.args); return a && `${n.name}(${a.join(", ")})`; }
    default: return null;
  }
}

/** The model's `root = Panel(title, [children], …)` (a first answer names it `panel`) with the pinned server statements moved to the top of its list. */
function pinnedRoot(s: Shape, figures: ReadonlyMap<string, string>): string | null {
  const pinned = PINNED_FIRST.filter((n) => figures.has(n));
  if (pinned.length === 0 || s.root.k !== "Comp" || s.root.name !== "Panel") return null;
  const [title, list, ...rest] = s.root.args;
  const children = list?.k === "Arr" ? list.els : [];
  const isPinned = (c: ASTNode) => c.k === "Ref" && (pinned as readonly string[]).includes(c.n);
  const head = children.slice(0, pinned.length);
  if (head.length === pinned.length && head.every((c, i) => c.k === "Ref" && c.n === pinned[i])) return null;
  const others = children.filter((c) => !isPinned(c));
  const args = [title ? langOf(title) : '""', `[${[...pinned, ...others.map(langOf)].join(", ")}]`, ...rest.map(langOf)];
  return args.every((a) => a !== null) && !others.some((c) => langOf(c) === null) ? `${s.name} = Panel(${args.join(", ")})\n` : null;
}

/** Lead reads the dropped-lead check runs at once, of the pool's ten connections, so other requests keep theirs. */
const DROPPED_LEAD_READS = 4;
const SHOWN_LEAD = /\b(?:LeadCard|CheckSteps)\(\s*"([0-9a-f-]{36})"/gi;
const PANEL_ROOT = /^\s*([A-Za-z_]\w*)\s*=\s*Panel\(/;

/**
 * Rules review I7 (rule 6): a dropped lead stays visible whatever the model chose to write. For each lead this request supplied
 * that the store has as dropped and no panel statement shows, the server's LeadCard, then the panel's root again with those cards
 * listed last (the last root wins). Nothing when the panel has no root this can rewrite. Open leads stay the model's choice.
 */
export async function missingDroppedLeads(db: Db, panel: readonly string[], supplied: ReadonlySet<string>, investigationId?: string): Promise<string[]> {
  const shown = new Set(panel.flatMap((t) => [...t.matchAll(SHOWN_LEAD)].map((m) => (m[1] as string).toLowerCase())));
  const rootText = [...panel].reverse().find((t) => PANEL_ROOT.test(t));
  const root = rootText ? shapeOf(rootText) : null;
  if (!root || root.root.k !== "Comp") return [];
  // A few at a time (Task 12): one after another, a search's 79 leads held the answer's end 14 s on a live run; all at once,
  // they would queue ahead of every other request's queries on the shared pool. inBatches keeps the given order.
  // ponytail: one read per lead, DROPPED_LEAD_READS at once; one batched query is the follow-up if a search raises hundreds.
  const ids = [...supplied].filter((id) => !shown.has(id.toLowerCase()));
  const found = await inBatches(ids, DROPPED_LEAD_READS, (id) => leadWithSteps(db, id, investigationId));
  const cards = found.flatMap((l, i) => {
    if (l?.lead.status !== "dropped") return [];
    const name = `dropped_lead_${(ids[i] as string).replace(/-/g, "").slice(0, 12)}`;
    return [{ name, text: serverStatement(name, "LeadCard", l) }];
  });
  if (cards.length === 0) return [];
  const [title, list, ...rest] = root.root.args;
  const children = list?.k === "Arr" ? list.els : [];
  const args = [title ? langOf(title) : '""', all([...children]), ...rest.map(langOf)];
  if (args.some((a) => a === null)) return [];
  const listed = `[${[args[1] as string, ...cards.map((c) => c.name)].filter((x) => x !== "").join(", ")}]`;
  return [...cards.map((c) => c.text), `${root.name} = Panel(${[args[0], listed, ...args.slice(2)].join(", ")})\n`];
}

/** The elements of a list written back, comma-joined; null when one cannot be. */
function all(xs: readonly ASTNode[]): string | null {
  const out = xs.map(langOf);
  return out.every((x) => x !== null) ? out.join(", ") : null;
}

/** One panel statement from the checked stream, vetted: passed on, replaced by the server's lead statement, or dropped. */
/** `supplied`: the lead ids this request's own run_hunts calls raise; any other id is not supplied. */
/** `figures`: a tap panel's server-written figure statements by name (lib/panel/statements.ts). When given, a statement under
 * one of those names is replaced by the server's, and any other StatTile or Bars is dropped, so no other number is shown. */
/** `investigationId`: the lead is shown as this investigation sees it (its own person answers, no one else's). */
/** `pins`: server statements a first answer's panel opens with (a bill question's card): kept first, never written by the model. */
export async function vetPanelStatement(db: Db, written: string, supplied: ReadonlySet<string>, figures?: ReadonlyMap<string, string>, investigationId?: string, pins?: ReadonlyMap<string, string>): Promise<StreamEvent> {
  const said = recordsOnly(written); // rule 4: "lobbied for themselves" is written "in-house"
  const parsed = shapeOf(said);
  // A statement the check cannot read is never passed on unvetted (security review I3).
  if (!parsed) return { type: "statement_dropped", name: /^\s*([A-Za-z_]\w*)\s*=/.exec(said)?.[1] ?? "", reason: "malformed" };
  const pinned = pins?.get(parsed.name);
  if (pinned !== undefined) return { type: "statements", target: "panel", text: pinned };
  // Rules review I4 and I5: tiers set from the records, titles without the model's numbers.
  const mine = owned(parsed.root);
  const lang = mine === parsed.root ? null : langOf(mine);
  if (mine !== parsed.root && lang === null && !figures?.has(parsed.name)) return { type: "statement_dropped", name: parsed.name, reason: "invalid_props" };
  const s = lang === null ? parsed : { ...parsed, root: mine };
  const text = lang === null ? said : `${parsed.name} = ${lang}\n`;
  const out = await vetShape(db, s, text, supplied, figures, investigationId);
  const root = out.type === "statements" && out.text === text && pins && !figures ? pinnedRoot(s, pins) : null;
  if (root) return { type: "statements", target: "panel", text: root };
  // What the model wrote and the server let through as written: every record it leans on must be on file and show it (Important 4).
  if (out.type !== "statements" || out.text !== text || figures?.get(s.name) === text) return out;
  const problem = await recordProblem(db, s.root);
  return problem ? { type: "statement_dropped", name: s.name, ...problem } : out;
}

async function vetShape(db: Db, s: Shape, text: string, supplied: ReadonlySet<string>, figures: ReadonlyMap<string, string> | undefined, investigationId: string | undefined): Promise<StreamEvent> {
  const pass: StreamEvent = { type: "statements", target: "panel", text };
  const server = figures?.get(s.name);
  if (server !== undefined) return { type: "statements", target: "panel", text: server };
  if (s.serverOnly.length > 0) return { type: "statement_dropped", name: s.name, reason: "model_wrote_figure", component: s.serverOnly[0] };
  if (s.figures.length > 0) return { type: "statement_dropped", name: s.name, reason: "model_wrote_figure", component: s.figures[0] };
  if (s.badges.length > 0) return { type: "statement_dropped", name: s.name, reason: "model_wrote_badge", component: s.badges[0] };
  if (figures) {
    const root = pinnedRoot(s, figures);
    if (root) return { type: "statements", target: "panel", text: root };
  }
  const rootIsLead = s.root.k === "Comp" && LEAD_COMPONENTS.has(s.root.name);
  // A lead written inside another statement cannot be replaced piece by piece: it is dropped whole, never shown as the model wrote it.
  if (s.nested.length > 0 && !rootIsLead) return { type: "statement_dropped", name: s.name, reason: "unknown_lead", component: s.nested[0] };
  if (!rootIsLead || s.root.k !== "Comp") return pass;
  const first = s.root.args[0];
  const id = first?.k === "Str" ? first.v : null;
  const found = id !== null && UUID.test(id) && supplied.has(id) ? await leadWithSteps(db, id, investigationId) : null;
  if (!found) return { type: "statement_dropped", name: s.name, reason: "unknown_lead", component: s.root.name };
  return { type: "statements", target: "panel", text: serverStatement(s.name, s.root.name, found) };
}
