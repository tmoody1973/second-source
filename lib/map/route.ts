// Where each line on the map runs (Task 24a). Every line has its own attachment point on each box and its own vertical
// channel between the columns, so two lines never share a stretch and both ends of each stay readable. Lines leave a box on
// its right side and enter the next column's box on its left; a line that skips a column crosses it between boxes.
import type { LinkView } from "./display";

export type Point = { x: number; y: number };
/** `below`: room under the box that a line must not cross, a family note's (Task 30b); 0 when absent. */
export type Rect = { id: string; column: number; x: number; y: number; below?: number };
export type Dims = { w: number; h: number; gap: number };
export type DrawnLink = { key: string; link: LinkView; from: string; to: string };
/** `points`: the right-angle path, from the box further left. `marker`: where the line's control sits, near its quieter end. */
/** `hit`: the side of the square target around the marker, 44px (DESIGN.md) unless that would overlap another square's. */
/** `start`: the box the points begin at. */
export type MapRoute = DrawnLink & { points: readonly Point[]; marker: Point; hit: number; start: string };

type Job = { l: DrawnLink; a: Rect; b: Rect; same: boolean; sy: number; ty: number; nA: number; nB: number; lane: number; c1: number; c2: number };

const CLEAR = 4; // the least distance between two parallel stretches of different lines

/** Spreads the lines on each box side, ordered by where their other end is, so lines leaving one box do not cross there. */
function ports(jobs: Job[], d: Dims): void {
  const sides = new Map<string, { job: Job; end: "a" | "b"; other: number }[]>();
  const add = (box: Rect, side: string, job: Job, end: "a" | "b", other: Rect) => {
    const k = `${box.id}|${side}`;
    sides.set(k, [...(sides.get(k) ?? []), { job, end, other: other.y }]);
  };
  for (const j of jobs) {
    add(j.a, "R", j, "a", j.b);
    add(j.b, j.same ? "R" : "L", j, "b", j.a);
  }
  for (const list of sides.values()) {
    list.sort((p, q) => p.other - q.other || p.job.l.key.localeCompare(q.job.l.key));
    list.forEach((p, i) => {
      const box = p.end === "a" ? p.job.a : p.job.b;
      const y = Math.round(box.y + (d.h * (i + 1)) / (list.length + 1));
      if (p.end === "a") Object.assign(p.job, { sy: y, nA: list.length });
      else Object.assign(p.job, { ty: y, nB: list.length });
    });
  }
  // A line entering a box level with another line leaving the box to its left would run along it: move the entering one.
  const leaving = (col: number, self: Job) => jobs.filter((j) => j !== self && j.a.column === col).map((j) => j.sy);
  for (const j of jobs.filter((x) => !x.same)) {
    const near = leaving(j.b.column - 1, j); // its own start, level with its end, is a straight line: leave it
    for (let step = 0; step < 8 && near.some((y) => Math.abs(y - j.ty) < CLEAR); step++) j.ty += j.ty + CLEAR < j.b.y + d.h ? CLEAR : -CLEAR;
  }
}

/** A line that skips columns crosses them in a free row between boxes, clear of every other line's ports and crossings. */
function lanes(jobs: Job[], rects: readonly Rect[], d: Dims): void {
  const used: number[] = [];
  for (const j of jobs.filter((x) => x.b.column - x.a.column > 1)) {
    const between = rects.filter((r) => r.column > j.a.column && r.column < j.b.column);
    const portYs = jobs.filter((x) => x.a.column >= j.a.column && x.a.column < j.b.column).flatMap((x) => [x.sy, x.ty]);
    const free = (y: number) =>
      between.every((r) => y < r.y - 8 || y > r.y + d.h + (r.below ?? 0) + 8) && [...used, ...portYs].every((u) => Math.abs(u - y) >= CLEAR + 2);
    const mid = Math.round((j.sy + j.ty) / 2);
    let lane = mid;
    for (let k = 1; !free(lane) && k < 4000; k++) lane = mid + (k % 2 === 1 ? 1 : -1) * Math.ceil(k / 2) * 2;
    j.lane = lane;
    used.push(lane);
  }
}

/** Gives every vertical stretch in a gap its own x, evenly spread across the gap. */
function channels(jobs: Job[], d: Dims, columnX: (c: number) => number): void {
  const gaps = new Map<number, { job: Job; which: "c1" | "c2"; y1: number; y2: number }[]>();
  const add = (g: number, job: Job, which: "c1" | "c2", y1: number, y2: number) => gaps.set(g, [...(gaps.get(g) ?? []), { job, which, y1, y2 }]);
  for (const j of jobs) {
    if (j.same || j.b.column === j.a.column + 1) add(j.a.column, j, "c1", j.sy, j.ty);
    else {
      add(j.a.column, j, "c1", j.sy, j.lane);
      add(j.b.column - 1, j, "c2", j.lane, j.ty);
    }
  }
  for (const [g, list] of gaps) {
    // A stretch that runs down turns right of the ones below it; one that runs up turns left of the ones below it. Then a fan of
    // lines out of one box, or into one, never crosses itself. Downward ones take the left of the gap, upward ones the right.
    const down = (p: { y1: number; y2: number }) => p.y2 >= p.y1;
    list.sort((p, q) =>
      down(p) !== down(q) ? (down(p) ? -1 : 1) : (down(p) ? q.y1 - p.y1 || q.y2 - p.y2 : p.y1 - q.y1 || p.y2 - q.y2) || p.job.l.key.localeCompare(q.job.l.key));
    const start = columnX(g) + d.w;
    list.forEach((p, i) => {
      p.job[p.which] = Math.round(start + (d.gap * (i + 1)) / (list.length + 1));
    });
  }
}

export function routeLinks(rects: readonly Rect[], links: readonly DrawnLink[], d: Dims, columnX: (c: number) => number): MapRoute[] {
  const byId = new Map(rects.map((r) => [r.id, r]));
  const jobs: Job[] = links.flatMap((l) => {
    let [a, b] = [byId.get(l.from), byId.get(l.to)];
    if (!a || !b) return [];
    if (b.column < a.column || (b.column === a.column && b.y < a.y)) [a, b] = [b, a];
    return [{ l, a, b, same: a.column === b.column, sy: 0, ty: 0, nA: 1, nB: 1, lane: 0, c1: 0, c2: 0 }];
  });
  ports(jobs, d);
  lanes(jobs, rects, d);
  channels(jobs, d, columnX);
  const routed = jobs.map((j) => {
    const [sx, tx] = [j.a.x + d.w, j.same ? j.b.x + d.w : j.b.x];
    const points: Point[] = j.same || j.b.column === j.a.column + 1
      ? [{ x: sx, y: j.sy }, { x: j.c1, y: j.sy }, { x: j.c1, y: j.ty }, { x: tx, y: j.ty }]
      : [{ x: sx, y: j.sy }, { x: j.c1, y: j.sy }, { x: j.c1, y: j.lane }, { x: j.c2, y: j.lane }, { x: j.c2, y: j.ty }, { x: tx, y: j.ty }];
    const last = points[points.length - 2] as Point;
    const first = points[1] as Point;
    // The square sits on the stretch at its quieter end, 14px from the box, or halfway when the stretch is shorter.
    const stretch = j.nB <= j.nA ? { box: tx, turn: last.x, y: j.ty } : { box: sx, turn: first.x, y: j.sy };
    const dir = Math.sign(stretch.turn - stretch.box) || 1;
    const marker = { x: stretch.box + dir * Math.min(14, Math.abs(stretch.turn - stretch.box) / 2), y: stretch.y };
    return { ...j.l, points, marker, hit: TARGET, start: j.a.id, stretch, dir };
  });
  // One at a time, shortest stretch first (it has the least room), so each square can step along its line away from the squares
  // already placed (quality review 11); the routes keep their order.
  const room = (x: (typeof routed)[number]) => Math.abs(x.stretch.turn - x.stretch.box);
  const spots = [...routed].sort((p, q) => room(p) - room(q)).reduce((done, { stretch, dir, ...r }) => done.set(r.key, clearSpot(r, stretch, dir, routed, [...done.values()])), new Map<string, Point>());
  const placed = routed.map((r) => ({ key: r.key, link: r.link, from: r.from, to: r.to, points: r.points, start: r.start, marker: spots.get(r.key) ?? r.marker }));
  // Two targets of side t centred d apart (the larger of dx and dy) overlap when t > d, so each is at most its nearest neighbour's d.
  return placed.map((r) => ({ ...r, hit: Math.max(SQUARE, Math.min(TARGET, ...placed.filter((o) => o.key !== r.key).map((o) => apart(r.marker, o.marker)))) }));
}

const TARGET = 44; // DESIGN.md: touch targets are at least 44px in the app
const SQUARE = 10; // the drawn square: a target is never smaller

const SQUARE_CLEAR = 12; // the least distance from a square to another line's vertical stretch (review I5)
const EDGE = 6; // a square keeps this far from the box and from its own turn

const apart = (p: Point, q: Point) => Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y));

/**
 * The square's spot on its stretch nearest the usual one, at least SQUARE_CLEAR from every other line running across it and, where
 * the stretch has room, a full 44px target from every square already placed. ponytail: greedy in route order; where no spot keeps
 * 44px, the target shrinks so two never overlap (routeLinks).
 */
function clearSpot(r: Omit<MapRoute, "hit">, s: { box: number; turn: number; y: number }, dir: number, all: readonly Omit<MapRoute, "hit">[], taken: readonly Point[]): Point {
  const verticals = all.filter((o) => o.key !== r.key).flatMap((o) =>
    o.points.slice(1).flatMap((q, i) => {
      const p = o.points[i] as Point;
      return p.x === q.x && s.y >= Math.min(p.y, q.y) - SQUARE_CLEAR && s.y <= Math.max(p.y, q.y) + SQUARE_CLEAR ? [p.x] : [];
    }),
  );
  const clear = (x: number) => verticals.every((v) => Math.abs(v - x) >= SQUARE_CLEAR);
  const roomy = (x: number) => taken.every((t) => apart({ x, y: s.y }, t) >= TARGET);
  if (clear(r.marker.x) && roomy(r.marker.x)) return r.marker;
  const length = Math.abs(s.turn - s.box);
  const spots = Array.from({ length: Math.max(0, Math.floor(length - 2 * EDGE) + 1) }, (_, i) => s.box + dir * (EDGE + i)).filter(clear);
  const near = (xs: number[]) => xs.sort((a, b) => Math.abs(a - r.marker.x) - Math.abs(b - r.marker.x))[0];
  const best = near(spots.filter(roomy)) ?? (clear(r.marker.x) ? r.marker.x : near(spots));
  return best === undefined ? r.marker : { x: best, y: s.y }; // ponytail: no clear spot on a very short stretch keeps the usual one
}
