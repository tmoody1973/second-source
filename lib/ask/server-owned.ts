// What the server owns in a model-written panel statement (rules review I4 and I5). A trust badge is set from the records, never
// taken from the model: every tier on a SourceChip, FilingCard or a row with a sourceRef becomes ground_truth when a record ref
// backs it (the record check, panel-records.ts, then makes sure that record is on file) and is removed when none does. A Panel,
// Section or FilingCard title keeps no count, dollar figure or percentage the model wrote. TierChip and VerdictChip carry no
// record or lead id the server could check, so one the model writes is dropped whole (lib/ask/leads.ts).
import type { ASTNode } from "@openuidev/lang-core";
import { stripCounts } from "./prose-counts";

export const BADGE_COMPONENTS = new Set(["TierChip", "VerdictChip"]);
const TIER_ARG: Readonly<Record<string, number>> = { SourceChip: 3, FilingCard: 3 };
const TITLE_ARG: Readonly<Record<string, number>> = { Panel: 0, Section: 0, FilingCard: 2 };
const REF = /^(lda|fec|congress|senate):\S+$/;
const GROUND: ASTNode = { k: "Str", v: "ground_truth" };
const isRef = (n: ASTNode | undefined) => n?.k === "Str" && REF.test(n.v);

const same = (a: readonly ASTNode[], b: readonly ASTNode[]) => a.length === b.length && a.every((x, i) => x === b[i]);

function comp(n: Extract<ASTNode, { k: "Comp" }>): ASTNode {
  let args = n.args.map(owned);
  const tier = TIER_ARG[n.name];
  if (tier !== undefined && args.length > tier) args = isRef(args[0]) ? args.map((a, i) => (i === tier ? GROUND : a)) : args.slice(0, tier);
  const title = TITLE_ARG[n.name];
  const t = title === undefined ? undefined : args[title];
  if (title !== undefined && t?.k === "Str") {
    const v = stripCounts(t.v);
    if (v !== t.v) args = args.map((a, i) => (i === title ? { k: "Str", v } : a));
  }
  const props = n.mappedProps ? Object.fromEntries(Object.entries(n.mappedProps).map(([k, v]) => [k, owned(v)])) : undefined;
  const propsSame = !props || Object.entries(props).every(([k, v]) => n.mappedProps?.[k] === v);
  return same(args, n.args) && propsSame ? n : { ...n, args, ...(props ? { mappedProps: props } : {}) };
}

function obj(n: Extract<ASTNode, { k: "Obj" }>): ASTNode {
  const entries = n.entries.map(([k, v]) => [k, owned(v)] as [string, ASTNode]);
  const backed = isRef(entries.find(([k]) => k === "sourceRef")?.[1]);
  const out = entries.flatMap(([k, v]): [string, ASTNode][] => (k !== "tier" ? [[k, v]] : backed ? [[k, GROUND]] : []));
  return out.length === n.entries.length && out.every(([k, v], i) => k === n.entries[i]?.[0] && v === n.entries[i]?.[1]) ? n : { ...n, entries: out };
}

/** The statement's expression with the server's tiers and count-free titles; the same object when nothing changed. */
export function owned(n: ASTNode): ASTNode {
  switch (n.k) {
    case "Comp": return comp(n);
    case "Obj": return obj(n);
    case "Arr": { const els = n.els.map(owned); return same(els, n.els) ? n : { ...n, els }; }
    default: return n;
  }
}
