// Review I5: on the NO FAKES map as the live answer drew it (2026-12-17, restamped by the current server checks), the Getty to
// NVG line ran down a channel 6px from the ABA to Katopis line's square, so a click near that square could land on the other line.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { LinkView, NodeView } from "@/lib/map/display";
import { mapScene } from "@/lib/map/layout";
import { mergeMap } from "@/lib/map/merge";
import { mapLinkViewProps, mapNodeProps } from "@/lib/map/schema";
import { parseStatement } from "@/lib/map/statements";

const stream = readFileSync("tests/fixtures/maps/nofakes-live.ndjson", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { type: string; target?: string; text?: string });
const program = stream.reduce((p, e) => (e.type === "statements" && e.target === "map" && e.text ? mergeMap(p, e.text.split("\n").filter(Boolean)) : p), "");
const props = <T,>(keys: string[], args: readonly string[]) =>
  Object.fromEntries(keys.flatMap((k, i) => {
    const v = args[i] === undefined ? null : (JSON.parse(args[i] as string) as unknown);
    return v === null ? [] : [[k, v]];
  })) as T;
const parsed = program.split("\n").flatMap((l) => parseStatement(l) ?? []);
const nodes = parsed.filter((p) => p.component === "MapNode").map((p) => props<NodeView>(Object.keys(mapNodeProps.shape), p.args));
const links = parsed.filter((p) => p.component === "MapLink").map((p) => props<LinkView>(Object.keys(mapLinkViewProps.shape), p.args));

const CLEAR = 12;

describe("the recorded NO FAKES map", () => {
  it("is the map the review saw: Chris Katopis's line to ABA and NVG's to Getty are both drawn", () => {
    const s = mapScene(nodes, links, { allOrgs: true });
    const ends = s.routes.map((r) => `${r.from}>${r.to}`);
    expect(ends).toContain("registrant:401105883>client:208144"); // CHRIS KATOPIS for the AMERICAN BAR ASSOCIATION
    expect(ends).toContain("registrant:76833>client:61382"); // NVG, LLC for GETTY IMAGES INC.
  });

  it(`keeps every square at least ${CLEAR}px clear of any other line's vertical stretch`, () => {
    const s = mapScene(nodes, links, { allOrgs: true });
    for (const r of s.routes) {
      for (const o of s.routes.filter((x) => x.key !== r.key)) {
        for (let i = 0; i + 1 < o.points.length; i++) {
          const [p, q] = [o.points[i], o.points[i + 1]] as [{ x: number; y: number }, { x: number; y: number }];
          if (p.x !== q.x) continue; // horizontal
          const spans = r.marker.y >= Math.min(p.y, q.y) - CLEAR && r.marker.y <= Math.max(p.y, q.y) + CLEAR;
          if (spans) expect(Math.abs(p.x - r.marker.x), `${r.key} square vs ${o.key}`).toBeGreaterThanOrEqual(CLEAR);
        }
      }
    }
  });
});
