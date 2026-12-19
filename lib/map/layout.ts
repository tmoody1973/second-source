// The map's layout (Task 24a), decided in plain functions: one column per kind, left to right (bill, organization, lobbying
// firm, lobbyist), organizations ranked by the dollars their own filings report, an in-house filer drawn once, lobbyists
// folded under the box that lists them, and lines routed so no two share a stretch (lib/map/route.ts).
import { countedRows, sum, type CountedRow } from "@/lib/panel/facts";
import { reportKind } from "@/lib/sources/lda";
import type { RecordRef } from "@/lib/domain";
import { isSolid, type LinkView, type NodeView } from "./display";
import { routeLinks, type DrawnLink, type MapRoute, type Point } from "./route";

export const BOX_W = 232;
export const BOX_H = 104; // a two-line name and a two-line figure, "$20,000 paid to the firm, on the 1 form shown here", fit uncut (Task 32)
export const ROW_GAP = 32;
/** The space between two columns, where the lines turn. */
export const GAP_X = 104; // three columns fit the 960px map at zoom 1 (1440 wide, less the 480 panel)
export const TOP_ORGS = 6;
/** A family note's two 14px lines under its box (MapNodeView): no line crosses it (Task 30b). */
export const NOTE_H = 30;

export type { Point };

/** The column a kind of box sits in, left to right. Pure, so a walkthrough can reveal the map one column at a time (Task 32). */
export function columnOf(kind: string): number {
  if (kind === "bill" || kind === "member" || kind === "committee") return 0; // what was asked about comes first
  if (kind === "organization") return 1;
  if (kind === "lobbying_firm") return 2;
  if (kind === "lobbyist") return 3;
  return 4; // a lead, after the people it concerns
}

export const columnX = (column: number): number => column * (BOX_W + GAP_X);

export type MapBox = {
  id: string;
  node: NodeView;
  column: number;
  x: number;
  y: number;
  /** The filing itself marks the client as the registrant (client_self_select): the organization lobbies for itself. */
  inHouse: boolean;
  /** A filing it files for itself: the In-house tag opens it, since a merged box's own hired line is not drawn (review I2b). */
  inHouseRef: string | null;
  /** How many filings the figure adds up, and their kind: "income", "expenses", or "income and expenses" (review I4). */
  amountFilings: number;
  amountKind: string | null;
  /** Dollars its own filings report, counted with the panel's rules (lib/panel/facts.ts); null when none gives an amount. */
  amountUsd: number | null;
  /** Lobbyists listed under this box and folded away until it is opened. */
  folded: number;
  /** Node ids drawn inside this box: the registrant of an in-house filer. */
  merged: readonly string[];
  /** The last drawn box of a name family: it carries the family's note, "N forms across M records with similar names" (rules I6). */
  familyEnd?: boolean;
};

export type MapScene = {
  boxes: readonly MapBox[];
  routes: readonly MapRoute[];
  /** The "+ N more" control under the organizations; null when there are no more than TOP_ORGS. */
  more: { hidden: number; expanded: boolean; x: number; y: number } | null;
};

export type SceneOptions = {
  /** Boxes whose lobbyists are shown: the ones the person has opened. */
  opened?: ReadonlySet<string>;
  /** Every organization, not only the top TOP_ORGS. */
  allOrgs?: boolean;
  /** While a stream is drawing: where boxes already stood. They keep their place; new boxes join the end of their column. */
  placed?: ReadonlyMap<string, Point>;
};

const party = (id: number | undefined) => (id === undefined ? null : { id, name: "" });

/**
 * The panel's amendment rule (lib/sources/lda.ts applyAmendments), on stamped lines: within one registrant, client and report
 * period, the latest-posted amendment replaces the report and earlier amendments (review I1).
 */
export function amendmentsApplied(links: readonly LinkView[]): LinkView[] {
  const one = [...new Map(links.map((l) => [l.recordRef, l])).values()];
  const keyOf = (l: LinkView) => {
    const kind = l.filedType ? reportKind(l.filedType) : null;
    return kind && l.filedPeriod ? { key: [l.filedFirm, l.filedClient, l.filedPeriod, kind.period].join("|"), amendment: kind.amendment } : null;
  };
  // The full posting time, as applyAmendments compares dt_posted; on a tie, the smaller filing id, as the panel's records are
  // ordered (lib/map/tap-context.ts byDateThenUuid), so two same-day amendments give one figure on the map and the panel.
  const posted = (l: LinkView) => l.filedPosted ?? l.filedDate ?? "";
  const later = (l: LinkView, prev: LinkView) => posted(l) > posted(prev) || (posted(l) === posted(prev) && l.recordRef < prev.recordRef);
  const latest = new Map<string, LinkView>();
  for (const l of one) {
    const k = keyOf(l);
    if (!k?.amendment) continue;
    const prev = latest.get(k.key);
    if (!prev || later(l, prev)) latest.set(k.key, l);
  }
  return one.filter((l) => {
    const k = keyOf(l);
    return !k || !latest.has(k.key) || latest.get(k.key) === l;
  });
}

/** The rows a box's dollars are counted from: one per distinct filing behind its solid lines, amendments applied. */
function rowsOf(links: readonly LinkView[]): CountedRow[] {
  const byRef = new Map<string, CountedRow>();
  for (const l of amendmentsApplied(links)) {
    if (byRef.has(l.recordRef)) continue;
    byRef.set(l.recordRef, {
      ref: l.recordRef as RecordRef,
      date: l.filedDate ?? null,
      period: l.filedPeriod ?? null,
      firm: party(l.filedFirm),
      client: party(l.filedClient),
      amountUsd: l.filedUsd ?? null,
      amountKind: l.filedKind ?? null,
      onBehalfOf: l.onBehalfOf ?? false,
    });
  }
  return [...byRef.values()];
}

/**
 * registrant id -> client id, where a solid line's own filing marks the client as the registrant itself (client_self_select)
 * and both its registrant and its client are drawn (rule 3): the filing's own ids are the shared identifier, whatever the line.
 */
function inHouseMerges(ids: ReadonlySet<string>, solid: readonly LinkView[]): Map<string, string> {
  const alias = new Map<string, string>();
  for (const l of solid) {
    if (l.selfFiled !== true) continue;
    const r = `registrant:${l.filedFirm}`;
    const c = `client:${l.filedClient}`;
    if (ids.has(r) && ids.has(c)) alias.set(r, c);
  }
  return alias;
}

type Draft = { id: string; node: NodeView; arrival: number; column: number; inHouse: boolean; inHouseRef: string | null; amountUsd: number | null; amountFilings: number; amountKind: string | null; merged: string[] };

/** Whether a filing behind a line is this box's own: it names the box as its client, or the box's registrant files for itself. */
function ownFiling(id: string, l: LinkView): boolean {
  const [kind, n] = id.split(":");
  const num = Number(n);
  if (kind === "client") return l.filedClient === num;
  if (kind === "registrant") return l.selfFiled === true && l.filedFirm === num;
  return false;
}

const kindOf = (rows: readonly CountedRow[]): string | null => {
  const kinds = new Set(rows.flatMap((r) => (r.amountKind ? [r.amountKind] : [])));
  return kinds.size === 2 ? "income and expenses" : ([...kinds][0] ?? null);
};

function drafts(nodes: readonly NodeView[], solid: readonly LinkView[], alias: ReadonlyMap<string, string>): Draft[] {
  const boxOf = (id: string) => alias.get(id) ?? id;
  const inHouse = new Set<string>();
  for (const l of solid) {
    if (l.selfFiled !== true) continue;
    for (const end of [l.from, l.to]) if (end === `client:${l.filedClient}` || end === `registrant:${l.filedFirm}`) inHouse.add(boxOf(end));
  }
  return nodes.flatMap((node, arrival) => {
    if (alias.has(node.id)) return [];
    const mine = solid.filter((l) => boxOf(l.from) === node.id || boxOf(l.to) === node.id);
    // A registrant is drawn as an organization only when every filing it is drawn through is its own (review C1).
    const ownOnly = mine.length > 0 && mine.every((l) => ownFiling(node.id, l));
    const column = inHouse.has(node.id) && (node.id.startsWith("client:") || ownOnly) ? 1 : columnOf(node.kind);
    const money = column === 1 ? countedRows(rowsOf(mine.filter((l) => ownFiling(node.id, l))), "client") : [];
    const merged = [...alias].flatMap(([r, c]) => (c === node.id ? [r] : []));
    const inHouseRef = inHouse.has(node.id) ? (mine.find((l) => l.selfFiled === true && ownFiling(node.id, l))?.recordRef ?? null) : null;
    return [{ id: node.id, node, arrival, column, inHouse: inHouse.has(node.id), inHouseRef, amountUsd: money.length > 0 ? sum(money).total : null, amountFilings: money.length, amountKind: kindOf(money), merged }];
  });
}

const byAmount = (a: Draft, b: Draft) => (b.amountUsd ?? -1) - (a.amountUsd ?? -1) || a.arrival - b.arrival;
/**
 * A bill question's ranked map (rulings of 2026-12-18, decisions 038 and 039): its client boxes carry the rank the server wrote in
 * their own statements, so a saved or shared copy is ordered as the live one was. The organization column then follows the rank,
 * top to bottom, and shows every organization (the map is already held to MAP_ORG_CAP); others follow, by dollars.
 */
export const isRankedMap = (nodes: readonly Pick<NodeView, "rank">[]): boolean => nodes.some((n) => n.rank !== undefined);
const rankOf = (d: Draft) => d.node.rank ?? Number.POSITIVE_INFINITY;
const byRank = (a: Draft, b: Draft) => rankOf(a) - rankOf(b) || byAmount(a, b);
/** The organization column's order: by rank when there is one, else by dollars. */
const orgOrder = (ranked: boolean) => (ranked ? byRank : byAmount);

/** Which boxes are drawn: the top organizations, firms that still have one of theirs, lobbyists of opened boxes. */
function visibility(ds: readonly Draft[], drawn: readonly DrawnLink[], o: SceneOptions, ranked: boolean) {
  const near = new Map<string, string[]>();
  for (const l of drawn) {
    near.set(l.from, [...(near.get(l.from) ?? []), l.to]);
    near.set(l.to, [...(near.get(l.to) ?? []), l.from]);
  }
  const column = new Map(ds.map((d) => [d.id, d.column]));
  const placedY = (d: Draft) => o.placed?.get(d.id)?.y ?? Number.POSITIVE_INFINITY;
  const orgs = ds.filter((d) => d.column === 1).sort(o.placed ? (a, b) => placedY(a) - placedY(b) || a.arrival - b.arrival : orgOrder(ranked));
  const shownOrgs = new Set((o.allOrgs || ranked ? orgs : orgs.slice(0, TOP_ORGS)).map((d) => d.id));
  const hiddenOrgs = orgs.length - shownOrgs.size;
  const opened = o.opened ?? new Set<string>();
  const firmShown = (id: string) => {
    const ns = (near.get(id) ?? []).filter((x) => column.get(x) !== 3);
    return ns.length === 0 || ns.some((x) => column.get(x) !== 1 || shownOrgs.has(x));
  };
  const shown = new Set<string>();
  for (const d of ds) {
    if (d.column === 1 ? shownOrgs.has(d.id) : d.column === 2 ? firmShown(d.id) : d.column !== 3) shown.add(d.id);
  }
  const folded = new Map<string, number>();
  for (const d of ds.filter((x) => x.column === 3)) {
    const parents = (near.get(d.id) ?? []).filter((x) => shown.has(x));
    if ((near.get(d.id) ?? []).length === 0 || parents.some((x) => opened.has(x))) shown.add(d.id);
    else for (const p of parents) folded.set(p, (folded.get(p) ?? 0) + 1);
  }
  return { shown, folded, orgCount: orgs.length, hiddenOrgs, near };
}

/** Rows within each column: organizations by rank, else by dollars, the rest beside the boxes they connect to. */
function rowOrder(ds: readonly Draft[], near: ReadonlyMap<string, readonly string[]>, ranked: boolean): Map<number, Draft[]> {
  const cols = new Map<number, Draft[]>();
  for (const d of ds) cols.set(d.column, [...(cols.get(d.column) ?? []), d]);
  const row = new Map<string, number>();
  const set = (c: number, list: Draft[]) => {
    cols.set(c, list);
    list.forEach((d, i) => row.set(d.id, i));
  };
  // Column 0: the bill most of the drawn filings name first (what was asked about), then in the order they came.
  const links = (d: Draft) => (near.get(d.id) ?? []).length;
  set(0, [...(cols.get(0) ?? [])].sort((a, b) => links(b) - links(a) || a.arrival - b.arrival));
  set(1, [...(cols.get(1) ?? [])].sort(orgOrder(ranked)));
  for (const c of [...cols.keys()].filter((k) => k > 1).sort((a, b) => a - b)) {
    const bary = (d: Draft) => {
      const rs = (near.get(d.id) ?? []).flatMap((x) => (row.has(x) && (ds.find((y) => y.id === x)?.column ?? c) < c ? [row.get(x) as number] : []));
      return rs.length > 0 ? rs.reduce((s, r) => s + r, 0) / rs.length : Number.POSITIVE_INFINITY;
    };
    set(c, [...(cols.get(c) ?? [])].sort((a, b) => bary(a) - bary(b) || a.arrival - b.arrival));
  }
  return cols;
}

const STEP = BOX_H + ROW_GAP;

/**
 * The last drawn box of each name family on a ranked map (rules review I6): a family's records are ranked one after another, so a
 * family ends where the next rank is not drawn, is not in a family, or has other family counts. ponytail: two neighbouring
 * families with the same counts read as one, so the first one's note is left out; its numbers are the same as the note shown.
 */
export function familyEnds(nodes: readonly NodeView[]): Set<string> {
  const inFamily = (n: NodeView | undefined) => n !== undefined && n.rank !== undefined && (n.familyRecords ?? 0) >= 2;
  const byRank = new Map(nodes.filter(inFamily).map((n) => [n.rank as number, n]));
  const ends = new Set<string>();
  for (const [rank, n] of byRank) {
    const next = byRank.get(rank + 1);
    if ((n.notDrawn ?? 0) > 0 || !next || next.familyForms !== n.familyForms || next.familyRecords !== n.familyRecords) ends.add(n.id);
  }
  return ends;
}

/** Top-left positions. Settled: stacked, firms and lobbyists pulled level with what they connect to. Streaming: see `placed`. */
function positions(cols: ReadonlyMap<number, readonly Draft[]>, near: ReadonlyMap<string, readonly string[]>, placed?: ReadonlyMap<string, Point>, noted: ReadonlySet<string> = new Set()): Map<string, Point> {
  // A box with a family note under it is NOTE_H taller, so the next box in its column starts that much lower (quality review 12).
  const step = (d: Draft) => STEP + (noted.has(d.id) ? NOTE_H : 0);
  const at = new Map<string, Point>();
  for (const c of [...cols.keys()].sort((a, b) => a - b)) {
    const list = cols.get(c) ?? [];
    if (placed) {
      let next = Math.max(0, ...list.flatMap((d) => (placed.has(d.id) ? [(placed.get(d.id) as Point).y + step(d)] : [])));
      for (const d of list) {
        const kept = placed.get(d.id);
        if (kept) at.set(d.id, kept);
        else {
          at.set(d.id, { x: columnX(c), y: next });
          next += step(d);
        }
      }
      continue;
    }
    let next = 0;
    for (const d of list) {
      const ys = c > 1 ? (near.get(d.id) ?? []).flatMap((x) => (at.has(x) && (at.get(x) as Point).x < columnX(c) ? [(at.get(x) as Point).y] : [])) : [];
      const level = ys.length > 0 ? ys.reduce((s, y) => s + y, 0) / ys.length : 0;
      const y = Math.max(next, Math.round(level));
      at.set(d.id, { x: columnX(c), y });
      next = y + step(d);
    }
  }
  return at;
}

export function mapScene(nodes: readonly NodeView[], links: readonly LinkView[], o: SceneOptions = {}): MapScene {
  const ids = new Set(nodes.map((n) => n.id));
  const solid = links.filter((l) => isSolid(l.tier) && ids.has(l.from) && ids.has(l.to));
  const alias = inHouseMerges(ids, solid);
  const boxOf = (id: string) => alias.get(id) ?? id;
  const all = drafts(nodes, solid, alias);
  // A merged box's two lines on one filing to one box are one line, and a solid one wins over a dashed copy, whichever came first.
  const byFiling = new Map<string, DrawnLink>();
  links.forEach((link, i) => {
    const [from, to] = [boxOf(link.from), boxOf(link.to)];
    if (!ids.has(link.from) || !ids.has(link.to) || from === to) return;
    const same = `${from}|${to}|${link.recordRef}`;
    const prev = byFiling.get(same);
    if (!prev || (!isSolid(prev.link.tier) && isSolid(link.tier))) byFiling.set(same, { key: `link-${i}`, link, from, to });
  });
  const drawnAll: DrawnLink[] = [...byFiling.values()];
  const ranked = isRankedMap(nodes);
  const vis = visibility(all, drawnAll, o, ranked);
  const ds = all.filter((d) => vis.shown.has(d.id));
  const cols = rowOrder(ds, vis.near, ranked);
  if (o.placed) {
    const y = (d: Draft) => o.placed?.get(d.id)?.y ?? Number.POSITIVE_INFINITY;
    for (const [c, list] of cols) cols.set(c, [...list].sort((a, b) => y(a) - y(b) || a.arrival - b.arrival));
  }
  const ends = isRankedMap(nodes) ? familyEnds(nodes) : new Set<string>();
  const at = positions(cols, vis.near, o.placed, ends);
  const boxes: MapBox[] = ds.map((d) => ({ ...(at.get(d.id) as Point), id: d.id, node: d.node, column: d.column, inHouse: d.inHouse, inHouseRef: d.inHouseRef, amountUsd: d.amountUsd, amountFilings: d.amountFilings, amountKind: d.amountKind, folded: vis.folded.get(d.id) ?? 0, merged: d.merged, ...(ends.has(d.id) ? { familyEnd: true } : {}) }));
  const drawn = drawnAll.filter((l) => vis.shown.has(l.from) && vis.shown.has(l.to));
  const orgBottom = Math.max(-ROW_GAP, ...boxes.filter((b) => b.column === 1).map((b) => b.y + BOX_H));
  const more = vis.orgCount > TOP_ORGS && !ranked ? { hidden: vis.hiddenOrgs, expanded: o.allOrgs === true, x: columnX(1), y: orgBottom + ROW_GAP } : null;
  return { boxes, routes: routeLinks(boxes.map((b) => (b.familyEnd ? { ...b, below: NOTE_H } : b)), drawn, { w: BOX_W, h: BOX_H, gap: GAP_X }, columnX), more };
}
