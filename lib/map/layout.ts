// Left-to-right placement with dagre. Nodes already placed never move when new ones arrive.
import { Graph, layout as dagreLayout } from "@dagrejs/dagre";

export const NODE_WIDTH = 200;
export const NODE_HEIGHT = 72;
const GAP = 24;

export type Point = { x: number; y: number };
type N = { id: string };
type L = { from: string; to: string };

const overlaps = (a: Point, b: Point): boolean => Math.abs(a.x - b.x) < NODE_WIDTH && Math.abs(a.y - b.y) < NODE_HEIGHT;

/** Top-left positions. `placed` is what the map already shows; those entries are returned unchanged. */
export function layout(nodes: readonly N[], links: readonly L[], placed: ReadonlyMap<string, Point> = new Map()): ReadonlyMap<string, Point> {
  const g = new Graph({ multigraph: true });
  g.setGraph({ rankdir: "LR", nodesep: GAP, ranksep: 96 });
  g.setDefaultEdgeLabel(() => ({}));
  const ids = new Set(nodes.map((n) => n.id));
  for (const n of nodes) g.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  links.forEach((l, i) => {
    if (ids.has(l.from) && ids.has(l.to)) g.setEdge(l.from, l.to, {}, String(i));
  });
  dagreLayout(g);
  const out = new Map<string, Point>();
  for (const n of nodes) {
    const kept = placed.get(n.id);
    if (kept) out.set(n.id, kept);
  }
  for (const n of nodes) {
    if (out.has(n.id)) continue;
    const d = g.node(n.id);
    let p: Point = { x: d.x - NODE_WIDTH / 2, y: d.y - NODE_HEIGHT / 2 };
    // dagre knows nothing of boxes it did not move: slide a new box down until it is clear of every placed one.
    while ([...out.values()].some((o) => overlaps(o, p))) p = { x: p.x, y: p.y + NODE_HEIGHT + GAP };
    out.set(n.id, p);
  }
  return out;
}
