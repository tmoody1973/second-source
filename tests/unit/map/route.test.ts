// Task 24a rule 1: two different lines never share a stretch that would make their ends ambiguous.
import { describe, expect, it } from "vitest";
import type { LinkView, NodeView } from "@/lib/map/display";
import { BOX_H, BOX_W, mapScene, type MapScene } from "@/lib/map/layout";
import type { Point } from "@/lib/map/route";

const node = (id: string, kind: string): NodeView => ({ id, kind, label: id, tier: "tentative" });
let n = 0;
const link = (from: string, to: string, relationship: string): LinkView => ({
  from, to, relationship, recordRef: `lda:00000000-0000-0000-0000-${String(++n).padStart(12, "0")}`, tier: "ground_truth", filedUsd: n * 1000, filedKind: "income",
});

/** A busy map: one bill, six organizations, three firms (one hired by four), lobbyists opened on two of them, and lines that
 * skip a column (a firm's own filing naming the bill; an organization listing a lobbyist). */
function busy(): MapScene {
  const bill = node("bill:s1367-119", "bill");
  const orgs = Array.from({ length: 6 }, (_, i) => node(`client:${i + 1}`, "organization"));
  const firms = [1, 2, 3].map((i) => node(`registrant:${i}`, "lobbying_firm"));
  const lobs = [1, 2, 3, 4].map((i) => node(`lobbyist:${i}`, "lobbyist"));
  const links = [
    ...orgs.map((o) => link(o.id, bill.id, "lobbied_on")),
    ...orgs.slice(0, 4).map((o) => link("registrant:1", o.id, "hired")),
    link("registrant:2", "client:5", "hired"),
    link("registrant:3", "client:6", "hired"),
    link("registrant:2", "client:1", "hired"),
    link("registrant:1", bill.id, "lobbied_on"), // skips the organization column
    link("registrant:1", "lobbyist:1", "lists_lobbyist"),
    link("registrant:1", "lobbyist:2", "lists_lobbyist"),
    link("registrant:2", "lobbyist:3", "lists_lobbyist"),
    link("client:3", "lobbyist:4", "lists_lobbyist"), // skips the firm column
    link("registrant:1", "lobbyist:4", "lists_lobbyist"),
  ];
  return mapScene([bill, ...orgs, ...firms, ...lobs], links, { opened: new Set(["registrant:1", "registrant:2", "client:3"]) });
}

type Seg = { a: Point; b: Point };
const segments = (ps: readonly Point[]): Seg[] => ps.slice(1).map((b, i) => ({ a: ps[i] as Point, b }));
const horizontal = (s: Seg) => s.a.y === s.b.y;
const span = (s: Seg) => (horizontal(s) ? [Math.min(s.a.x, s.b.x), Math.max(s.a.x, s.b.x)] : [Math.min(s.a.y, s.b.y), Math.max(s.a.y, s.b.y)]) as [number, number];
const level = (s: Seg) => (horizontal(s) ? s.a.y : s.a.x);

describe("routes", () => {
  const s = busy();

  it("draws every line between two drawn boxes, with right-angle bends only", () => {
    expect(s.routes.length).toBe(19);
    for (const r of s.routes) for (const g of segments(r.points)) expect(g.a.x === g.b.x || g.a.y === g.b.y, r.key).toBe(true);
  });

  it("starts on the right side of the box further left and ends on the left side of the other", () => {
    const at = new Map(s.boxes.map((b) => [b.id, b]));
    for (const r of s.routes) {
      const [a, b] = [at.get(r.from)!, at.get(r.to)!].sort((p, q) => p.column - q.column);
      const first = r.points[0]!;
      const last = r.points[r.points.length - 1]!;
      expect(first.x).toBe(a!.x + BOX_W);
      expect(first.y).toBeGreaterThan(a!.y);
      expect(first.y).toBeLessThan(a!.y + BOX_H);
      expect(last.x).toBe(b!.x);
      expect(last.y).toBeGreaterThan(b!.y);
      expect(last.y).toBeLessThan(b!.y + BOX_H);
    }
  });

  it("no two lines run along each other: parallel stretches are at least 4px apart where they overlap", () => {
    const all = s.routes.flatMap((r) => segments(r.points).filter((g) => g.a.x !== g.b.x || g.a.y !== g.b.y).map((g) => ({ r: r.key, g })));
    for (const p of all) {
      for (const q of all) {
        if (p.r >= q.r || horizontal(p.g) !== horizontal(q.g)) continue;
        const [a0, a1] = span(p.g);
        const [b0, b1] = span(q.g);
        const overlap = Math.min(a1, b1) - Math.max(a0, b0);
        if (overlap > 0) expect(Math.abs(level(p.g) - level(q.g)), `${p.r} and ${q.r}`).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it("each line has its own attachment point on a box", () => {
    const ends = s.routes.flatMap((r) => [r.points[0]!, r.points[r.points.length - 1]!]).map((p) => `${p.x},${p.y}`);
    expect(new Set(ends).size).toBe(ends.length);
  });

  it("never passes through a box", () => {
    for (const r of s.routes) {
      for (const g of segments(r.points)) {
        for (const b of s.boxes) {
          const [x0, x1] = [Math.min(g.a.x, g.b.x), Math.max(g.a.x, g.b.x)];
          const [y0, y1] = [Math.min(g.a.y, g.b.y), Math.max(g.a.y, g.b.y)];
          const inside = x1 > b.x + 1 && x0 < b.x + BOX_W - 1 && y1 > b.y + 1 && y0 < b.y + BOX_H - 1;
          expect(inside, `${r.key} through ${b.id}`).toBe(false);
        }
      }
    }
  });

  it("lines fanning out of one box to the boxes beside it never cross each other", () => {
    const bill = node("bill:s1367-119", "bill");
    const orgs = Array.from({ length: 5 }, (_, i) => node(`client:${i + 1}`, "organization"));
    const fan = mapScene([bill, ...orgs], orgs.map((o) => link(o.id, bill.id, "lobbied_on")));
    const crossings = (s: MapScene) => {
      let count = 0;
      for (const p of s.routes) for (const q of s.routes) {
        if (p === q) continue;
        for (const h of segments(p.points).filter(horizontal)) for (const v of segments(q.points).filter((g) => !horizontal(g))) {
          const [x0, x1] = span(h);
          const [y0, y1] = span(v);
          if (level(v) > x0 && level(v) < x1 && level(h) > y0 && level(h) < y1) count++;
        }
      }
      return count;
    };
    expect(crossings(fan)).toBe(0);
  });

  it("puts each line's control on the line, near one of its ends", () => {
    for (const r of s.routes) {
      const on = segments(r.points).some((g) => span(g)[0] <= (horizontal(g) ? r.marker.x : r.marker.y) && (horizontal(g) ? r.marker.x : r.marker.y) <= span(g)[1] && level(g) === (horizontal(g) ? r.marker.y : r.marker.x));
      expect(on, r.key).toBe(true);
    }
  });
});

describe("a line between two boxes level with each other", () => {
  it("runs straight, with no jog", () => {
    const org = node("client:1", "organization");
    const firm = node("registrant:1", "lobbying_firm");
    const [r] = mapScene([org, firm], [link(firm.id, org.id, "hired")]).routes;
    expect(new Set(r!.points.map((p) => p.y)).size).toBe(1);
  });
});

describe("the target around each square (DESIGN.md: 44px touch targets)", () => {
  it("is 44px where the square stands alone, and never overlaps another square's target", () => {
    const s = busy();
    expect(s.routes.some((r) => r.hit === 44)).toBe(true);
    for (const r of s.routes) {
      expect(r.hit).toBeLessThanOrEqual(44);
      for (const o of s.routes.filter((x) => x.key !== r.key)) {
        const apart = Math.max(Math.abs(r.marker.x - o.marker.x), Math.abs(r.marker.y - o.marker.y));
        expect(apart, `${r.key} and ${o.key}`).toBeGreaterThanOrEqual(r.hit / 2 + o.hit / 2);
      }
    }
  });
});

describe("44px targets on a busy map (quality review 11)", () => {
  it("squares are spread along their lines so every target keeps 44px", () => {
    const small = busy().routes.filter((r) => r.hit < 44).map((r) => `${r.key}: ${r.hit}`);
    expect(small).toEqual([]);
  });
});

describe("a family note under a box (Task 30b, b)", () => {
  it("no line crosses the note: a line that skips the organization column takes another row", () => {
    const bill = node("bill:hr4346-117", "bill");
    const orgs = [1, 2, 3].map((i): NodeView => ({ ...node(`client:${i}`, "organization"), rank: i, ...(i === 1 ? { notDrawn: 3, familyForms: 9, familyRecords: 4 } : {}) }));
    const firm = node("registrant:1", "lobbying_firm");
    // The firm's own filing names the bill: its line crosses the organization column between two boxes.
    const links = [...orgs.map((o) => link(o.id, bill.id, "lobbied_on")), link("registrant:1", "client:3", "hired"), link("registrant:1", bill.id, "lobbied_on")];
    const scene = mapScene([bill, ...orgs, firm], links);
    const noted = scene.boxes.find((b) => b.id === "client:1")!;
    const note = { x1: noted.x, x2: noted.x + BOX_W, y1: noted.y + BOX_H, y2: noted.y + BOX_H + 30 };
    for (const r of scene.routes) {
      for (const s of segments(r.points)) {
        const [lo, hi] = span(s);
        const crosses = horizontal(s)
          ? s.a.y >= note.y1 && s.a.y <= note.y2 && lo < note.x2 && hi > note.x1
          : s.a.x > note.x1 && s.a.x < note.x2 && lo < note.y2 && hi > note.y1;
        expect(crosses, `${r.link.from} to ${r.link.to}`).toBe(false);
      }
    }
  });
});
