// Leads in a reply (rule 6, ruling 5). A LeadCard or CheckSteps the model writes is replaced by the one the server builds from the
// saved lead and its stored checks, copying only the lead's id. An id the app's hunts never saved is dropped, with its component named.
import { parseExpression, split, tokenize, walkAST, type ASTNode } from "@openuidev/lang-core";
import type { Db } from "@/lib/db/client";
import { leadWithSteps, type LeadStep, type LeadWithSteps } from "@/lib/leads/steps";
import type { StreamEvent } from "@/lib/stream/events";

const LEAD_COMPONENTS = new Set(["LeadCard", "CheckSteps"]);
/** Figures the server computes for a tap's panel (decision 021): the model never writes one of its own there. */
const FIGURE_COMPONENTS = new Set(["StatTile", "Bars"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A value written the way OpenUI Lang reads it: strings JSON-quoted, objects with bare keys. */
export function literal(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(literal).join(", ")}]`;
  if (v !== null && typeof v === "object") {
    return `{${Object.entries(v).flatMap(([k, x]) => (x === undefined ? [] : [`${k}: ${literal(x)}`])).join(", ")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

const stepLiteral = (s: LeadStep) => ({ id: s.id, question: s.question, state: s.state, settledBy: s.settledBy, resultText: s.resultText, evidenceRefs: s.evidenceRefs });

/** The statement the server stands behind: every field but the id comes from the saved lead. */
function serverStatement(name: string, component: string, l: LeadWithSteps): string {
  const steps = l.steps.map(stepLiteral);
  if (component === "CheckSteps") return `${name} = CheckSteps(${literal(l.lead.id)}, ${literal(steps)})\n`;
  const dropped = l.lead.droppedBy ? { checkId: l.lead.droppedBy.checkId, resultText: l.lead.droppedBy.resultText } : undefined;
  const args = [l.lead.id, l.lead.headline, l.lead.plainName, [...l.lead.evidenceRefs], l.lead.status, steps, ...(dropped ? [dropped] : [])];
  return `${name} = LeadCard(${args.map(literal).join(", ")})\n`;
}

type Shape = { name: string; root: ASTNode; nested: string[]; figures: string[] };
function shapeOf(text: string): Shape | null {
  try {
    const st = split(tokenize(text))[0];
    if (!st) return null;
    const root = parseExpression(st.tokens);
    const nested: string[] = [];
    const figures: string[] = [];
    walkAST(root, (n) => {
      if (n !== root && n.k === "Comp" && LEAD_COMPONENTS.has(n.name)) nested.push(n.name);
      if (n.k === "Comp" && FIGURE_COMPONENTS.has(n.name)) figures.push(n.name);
    });
    return { name: st.id, root, nested, figures };
  } catch {
    return null;
  }
}

/** One panel statement from the checked stream, vetted: passed on, replaced by the server's lead statement, or dropped. */
/** `supplied`: the lead ids this request's own run_hunts calls raise; any other id is not supplied. */
/** `figures`: a tap panel's server-written figure statements by name (lib/panel/statements.ts). When given, a statement under
 * one of those names is replaced by the server's, and any other StatTile or Bars is dropped, so no other number is shown. */
export async function vetPanelStatement(db: Db, text: string, supplied: ReadonlySet<string>, figures?: ReadonlyMap<string, string>): Promise<StreamEvent> {
  const pass: StreamEvent = { type: "statements", target: "panel", text };
  const s = shapeOf(text);
  if (!s) return pass;
  if (figures) {
    const server = figures.get(s.name);
    if (server !== undefined) return { type: "statements", target: "panel", text: server };
    if (s.figures.length > 0) return { type: "statement_dropped", name: s.name, reason: "model_wrote_figure", component: s.figures[0] };
  }
  const rootIsLead = s.root.k === "Comp" && LEAD_COMPONENTS.has(s.root.name);
  // A lead written inside another statement cannot be replaced piece by piece: it is dropped whole, never shown as the model wrote it.
  if (s.nested.length > 0 && !rootIsLead) return { type: "statement_dropped", name: s.name, reason: "unknown_lead", component: s.nested[0] };
  if (!rootIsLead || s.root.k !== "Comp") return pass;
  const first = s.root.args[0];
  const id = first?.k === "Str" ? first.v : null;
  const found = id !== null && UUID.test(id) && supplied.has(id) ? await leadWithSteps(db, id) : null;
  if (!found) return { type: "statement_dropped", name: s.name, reason: "unknown_lead", component: s.root.name };
  return { type: "statements", target: "panel", text: serverStatement(s.name, s.root.name, found) };
}
