// Task 32b: a finished investigation, as the walkthrough's input (./walk.ts). Only what the server checked and sent: the solid
// map lines whose record is an lda.gov filing (product rule 1: each is one filed form, with the facts the server stamped on it),
// the bill card the server wrote (any BillTimeline that reaches the browser is the app's; the model's is dropped), the boxes
// the map left off, and the search's own "first N returned". No model call and no fetch.
import { parseExpression, split, tokenize, type ASTNode } from "@openuidev/lang-core";
import type { RecordRef } from "@/lib/domain";
import type { LinkView, NodeView } from "@/lib/map/display";
import { isSolid } from "@/lib/map/display";
import { amendmentsApplied } from "@/lib/map/layout";
import { mapLinkViewProps, mapNodeProps } from "@/lib/map/schema";
import { parseStatement } from "@/lib/map/statements";
import { billTimelineProps, type BillTimelineProps } from "@/lib/openui/bill-schema";
import type { FactRow, Party } from "@/lib/panel/facts";
import { typeWords } from "@/lib/panel/rows";
import { billNumberLabel } from "@/lib/plain/summary";
import { parseBillId } from "@/lib/sources/lda";
import type { InvestigationState } from "@/lib/workspace/investigation";
import type { WalkBill, WalkInput } from "./walk";

const NODE_KEYS = Object.keys(mapNodeProps.shape);
const LINK_KEYS = Object.keys(mapLinkViewProps.shape);
const CARD_KEYS = Object.keys(billTimelineProps.shape);

const props = <T,>(keys: readonly string[], args: readonly string[]): T =>
  Object.fromEntries(keys.flatMap((k, i) => {
    const v = args[i] === undefined ? null : (JSON.parse(args[i] as string) as unknown);
    return v === null ? [] : [[k, v]];
  })) as T;

/** The map program's boxes and lines, as the renderer reads them. */
export function readMap(program: string): { nodes: NodeView[]; links: LinkView[] } {
  const parsed = program.split("\n").flatMap((l) => parseStatement(l) ?? []);
  return {
    nodes: parsed.filter((p) => p.component === "MapNode").map((p) => props<NodeView>(NODE_KEYS, p.args)),
    links: parsed.filter((p) => p.component === "MapLink").map((p) => props<LinkView>(LINK_KEYS, p.args)),
  };
}

/** A literal OpenUI value as JSON; a component call or a reference inside it is left out (undefined). */
function literal(n: ASTNode): unknown {
  switch (n.k) {
    case "Str":
    case "Num":
    case "Bool":
      return n.v;
    case "Null":
      return null;
    case "Arr":
      return n.els.map(literal).filter((x) => x !== undefined);
    case "Obj":
      return Object.fromEntries(n.entries.flatMap(([k, v]) => {
        const x = literal(v);
        return x === undefined || x === null ? [] : [[k, x]];
      }));
    default:
      return undefined;
  }
}

/** `bill_card = BillTimeline(...)` as the card's props, checked against its schema; the member cards are left out. */
export function readBillCard(text: string): BillTimelineProps | null {
  try {
    const st = split(tokenize(text))[0];
    if (!st) return null;
    const root = parseExpression(st.tokens);
    if (root.k !== "Comp" || root.name !== "BillTimeline") return null;
    const obj = Object.fromEntries(root.args.flatMap((a, i) => {
      const k = CARD_KEYS[i];
      const v = k === "members" ? undefined : literal(a);
      return k === undefined || v === undefined || v === null ? [] : [[k, v]];
    }));
    const parsed = billTimelineProps.safeParse(obj);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** YYYY-MM-DD in Washington: a record read at 8 pm Eastern was read that day, not the next UTC one. */
const EASTERN = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

/** The bill as the walkthrough reads it, from the server's card: its record's title, summary, actions and the day it was read. */
export function walkBillOf(card: BillTimelineProps, nodeId: string): WalkBill | null {
  const ref = nodeId.startsWith("bill:") ? parseBillId(nodeId.slice(5)) : null;
  if (!ref) return null;
  const ok = card.status === "ok";
  const t = card.track;
  const dated = t
    ? [
        ...t.steps.flatMap((s) => [...(s.date && s.action ? [{ date: s.date, text: s.action }] : []), ...(s.latest ? [s.latest] : [])]),
        ...(t.outcomeAction ? [t.outcomeAction] : []),
        ...(t.overrides ?? []),
      ]
    : [];
  // The latest by date; on one day, the later step (referred after introduced).
  const latest = dated.reduce<(typeof dated)[number] | null>((m, d) => (m === null || d.date >= m.date ? d : m), null);
  return {
    type: ref.type,
    number: String(ref.number),
    congress: ref.congress,
    title: ok ? (card.bill.title ?? null) : null,
    url: card.bill.url,
    summary: ok ? (card.summary?.text ?? null) : null,
    latest: ok ? latest : null,
    actions: ok && t ? dated.map((d) => ({ text: d.text })) : null,
    read: card.bill.fetchedAt ? EASTERN.format(new Date(card.bill.fetchedAt)) : null,
  };
}

/** The app's own bare WalkBill when no card was read: its number, its Congress and its Congress.gov page, nothing else. */
const PATH: Readonly<Record<string, string>> = { s: "senate-bill", hr: "house-bill", sjres: "senate-joint-resolution", hjres: "house-joint-resolution", sres: "senate-resolution", hres: "house-resolution", sconres: "senate-concurrent-resolution", hconres: "house-concurrent-resolution" };
const ordinal = (n: number): string => `${n}${[11, 12, 13].includes(n % 100) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
function bareBill(nodeId: string): WalkBill | null {
  const ref = parseBillId(nodeId.slice(5));
  if (!ref) return null;
  return { type: ref.type, number: String(ref.number), congress: ref.congress, title: null, url: `https://www.congress.gov/bill/${ordinal(ref.congress)}-congress/${PATH[ref.type]}/${ref.number}`, summary: null, latest: null, actions: null, read: null };
}

const PERIOD_N: Readonly<Record<string, number>> = { Q1: 1, Q2: 2, Q3: 3, Q4: 4, "Mid-year": 2, "Year-end": 4 };

/** One solid line's filing as a fact row, from the facts the server stamped on the line. */
function rowOf(l: LinkView, label: (id: string) => string | undefined): FactRow {
  const party = (kind: string, id: number | undefined, filed: string | undefined): Party | null =>
    id === undefined ? null : { id, name: filed ?? label(`${kind}:${id}`) ?? String(id) };
  const m = l.filedPeriod ? /^(Q[1-4]|Mid-year|Year-end) (\d{4})$/.exec(l.filedPeriod) : null;
  const year = m ? Number(m[2]) : Number((l.filedDate ?? "0").slice(0, 4));
  const code = l.filedType ?? "";
  return {
    ref: l.recordRef as RecordRef,
    date: l.filedDate ?? null,
    year,
    period: l.filedPeriod ?? null,
    periodKey: m ? year * 10 + (PERIOD_N[m[1] as string] ?? 0) : null,
    typeCode: code,
    typeWords: code ? typeWords(code) : "Form",
    noActivity: /Y$/i.test(code) && code.toUpperCase() !== "YY",
    replaces: 0,
    firm: party("registrant", l.filedFirm, l.filedFirmName),
    client: party("client", l.filedClient, l.filedClientName),
    amountUsd: l.filedUsd ?? null,
    amountKind: l.filedUsd === undefined ? null : (l.filedKind ?? null),
    onBehalfOf: l.onBehalfOf ?? false,
    ...(l.selfFiled !== undefined ? { selfFiled: l.selfFiled } : {}),
    lobbyists: [],
  };
}

const rowsOf = (links: readonly LinkView[], label: (id: string) => string | undefined): FactRow[] => {
  const seen = new Set<string>();
  return amendmentsApplied(links).flatMap((l) => (seen.has(l.recordRef) ? [] : (seen.add(l.recordRef), [rowOf(l, label)])));
};

const touches = (l: LinkView, id: string) => l.from === id || l.to === id;
const billLabelOf = (id: string): string => {
  const r = parseBillId(id.slice(5));
  return r ? billNumberLabel(r.type, String(r.number)) : id;
};

/** The walkthrough's input from a finished investigation: today is YYYY-MM-DD; question overrides the one the log holds. */
export function investigationInput(s: InvestigationState, o: { today: string; question?: string | null }): WalkInput {
  const { nodes, links } = readMap(s.map);
  const label = (id: string) => nodes.find((n) => n.id === id)?.label;
  const lda = links.filter((l) => isSolid(l.tier) && l.recordRef.startsWith("lda:") && l.filedClient !== undefined && l.filedFirm !== undefined);
  const bills = nodes.filter((n) => n.id.startsWith("bill:")).map((n) => ({ id: n.id, lines: lda.filter((l) => touches(l, n.id)).length }));
  const best = [...bills].sort((a, b) => b.lines - a.lines)[0];
  const billId = best && best.lines > 0 ? best.id : null;
  const cards = s.code.filter((c) => c.target === "panel" && /^\s*bill_card\s*=\s*BillTimeline\(/.test(c.text)).flatMap((c) => readBillCard(c.text) ?? []);
  const card = billId ? ([...cards].reverse().find((c) => c.bill.label === billLabelOf(billId)) ?? null) : null;
  const rows = rowsOf(billId ? lda.filter((l) => touches(l, billId)) : lda, label);
  const cardBusy = card?.lobbying && "counted" in card.lobbying ? (card.lobbying.busy ?? null) : null;
  const counted = card?.lobbying && "counted" in card.lobbying && !cardBusy ? card.lobbying.counted : null;
  const searched = s.work?.entries.find((e) => e.step === "search_lobbying" && e.truncated && e.count !== undefined);
  // lda.gov too busy to finish (the CHIPS run, 2026-12-17): part was read, which is not "its first N".
  const busy = cardBusy ?? (searched?.busy ? {} : null);
  const cut = searched && !searched.busy ? (searched.count ?? null) : null;
  const leftOff = new Set(s.notices.flatMap((n) => (n.event.type === "node_capped" ? [n.event.nodeId] : []))).size;
  const couldNot = s.notices.some((n) => n.event.type === "could_not_check" && n.event.source === "lda");
  const anySolid = links.some((l) => isSolid(l.tier));
  return {
    from: "map",
    question: o.question ?? s.work?.question ?? null,
    bill: billId ? ((card ? walkBillOf(card, billId) : null) ?? bareBill(billId)) : null,
    rows,
    onRecord: counted,
    searchCut: cut,
    busy,
    leftOff,
    otherBills: bills.filter((b) => b.id !== billId).map((b) => billLabelOf(b.id)),
    none: couldNot ? "could_not_check" : lda.length === 0 && anySolid ? "not_lobbying" : "no_records",
    today: o.today,
    search: null,
  };
}
