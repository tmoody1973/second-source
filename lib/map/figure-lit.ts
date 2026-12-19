// Which lines and boxes a panel figure lights on the map (Task 30b, item 6). Only a solid line whose own filing is one the figure is
// counted from is lit (rule 1: a solid line is one filed record), with the boxes it joins, and an in-house box whose own filing is
// one of them. A dashed line is never lit: nothing filed backs it yet. Pure, so the rule has one home.
import { isSolid } from "./display";
import type { MapScene } from "./layout";

export type FigureLit = { lines: ReadonlySet<string>; boxes: ReadonlySet<string>; drawn: number; filings: number };

export function figureLit(scene: MapScene, refs: readonly string[]): FigureLit {
  const want = new Set(refs);
  const hit = scene.routes.filter((r) => isSolid(r.link.tier) && want.has(r.link.recordRef));
  const boxes = new Set(hit.flatMap((r) => [r.from, r.to]));
  const own = scene.boxes.filter((b) => b.inHouseRef !== null && want.has(b.inHouseRef));
  for (const b of own) boxes.add(b.id);
  const drawn = new Set([...hit.map((r) => r.link.recordRef), ...own.map((b) => b.inHouseRef as string)]);
  return { lines: new Set(hit.map((r) => r.key)), boxes, drawn: drawn.size, filings: want.size };
}

const n = (k: number, one: string, many = `${one}s`) => `${k.toLocaleString("en-US")} ${k === 1 ? one : many}`;

/** The map's status line for a lit figure, in records and counts only. `plain`: Everyone's words, "form" for "filing". */
export function figureLine(lit: FigureLit, what: string, plain: boolean): string {
  const filing = plain ? "form" : "filing";
  if (lit.drawn === 0) return lit.filings === 1 ? `The 1 ${filing} behind ${what} is not drawn on this map.` : `None of the ${n(lit.filings, filing)} behind ${what} are drawn on this map.`;
  const of = lit.drawn === lit.filings ? `All ${n(lit.filings, filing)}` : `${lit.drawn.toLocaleString("en-US")} of the ${n(lit.filings, filing)}`;
  return `Shown on the map: ${of} behind ${what}, as ${n(lit.lines.size, "line")} joining ${n(lit.boxes.size, "box", "boxes")}. Esc clears.`;
}
