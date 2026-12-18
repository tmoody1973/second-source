// A shared link's preview picture (Task 30b, item 8): the saved map as it is drawn on screen, read from the saved events only.
// The same replay, the same box placement (lib/map/layout.ts) and the same lines; nothing is invented, and a map with nothing
// on it is said to be empty rather than drawn as something; it is not called "no records found", since an answer that was cut
// short also saves an empty map. Pure, so the picture's content has one tested home.
import { readMap } from "@/lib/learn/from-map";
import { isSolid, withFiledNames } from "@/lib/map/display";
import { BOX_H, BOX_W, NOTE_H, mapScene } from "@/lib/map/layout";
import { replay, type Segment } from "./replay";

export type PreviewBox = { id: string; x: number; y: number; w: number; h: number; label: string; kind: string };
export type PreviewLine = { d: string; solid: boolean };
export type PreviewMap = { boxes: PreviewBox[]; lines: PreviewLine[]; width: number; height: number; solid: number; dashed: number };

export function previewMap(segments: readonly Segment[]): PreviewMap {
  const { nodes, links } = readMap(replay(segments).map);
  const scene = mapScene(withFiledNames(nodes, links), links);
  const raw = scene.boxes.map((b) => ({ id: b.id, x: b.x, y: b.y, w: BOX_W, h: BOX_H + (b.node.notDrawn ? NOTE_H : 0), label: b.node.label, kind: b.node.kind }));
  const points = scene.routes.flatMap((r) => r.points);
  const xs = [...raw.flatMap((b) => [b.x, b.x + b.w]), ...points.map((p) => p.x)];
  const ys = [...raw.flatMap((b) => [b.y, b.y + b.h]), ...points.map((p) => p.y)];
  if (raw.length === 0) return { boxes: [], lines: [], width: 0, height: 0, solid: 0, dashed: 0 };
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const lines = scene.routes.map((r) => ({
    d: r.points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x - x0} ${p.y - y0}`).join(" "),
    solid: isSolid(r.link.tier),
  }));
  return {
    boxes: raw.map((b) => ({ ...b, x: b.x - x0, y: b.y - y0 })),
    lines,
    width: Math.max(...xs) - x0,
    height: Math.max(...ys) - y0,
    solid: lines.filter((l) => l.solid).length,
    dashed: lines.filter((l) => !l.solid).length,
  };
}

/** The picture's count line, records and counts only: what a solid and a dashed line are, as the map's key says. */
export function previewCounts(m: Pick<PreviewMap, "boxes" | "solid" | "dashed">): string {
  if (m.boxes.length === 0) return "No boxes were drawn on this saved map.";
  const n = (k: number, one: string, many: string) => `${k.toLocaleString("en-US")} ${k === 1 ? one : many}`;
  const parts = [n(m.boxes.length, "box", "boxes"), `${n(m.solid, "solid line", "solid lines")}, each one filed record`];
  if (m.dashed > 0) parts.push(`${n(m.dashed, "dashed line", "dashed lines")}, not yet checked`);
  return parts.join(" · ");
}

// The picture's heading, laid out above the map's frame (quality review 16). Pixels in the 1200 x 630 picture.
export const FRAME_TOP = 236;
/** Where the heading starts: the top padding, the name row and the gap under it. */
export const HEADING_TOP = 94;
export const HEADING_LEADING = 1.05;
/** The bill line under the heading, with its gap. */
export const BILL_LINE = 38;
const HEADING_WIDTH = 1104;
const CHAR_EM = 0.72; // ponytail: Archivo Black capitals average about 0.72em; a measured width would be exact

/** The largest size whose wrapped lines fit above the frame, and the lines it may use: at most three, clamped with an ellipsis. */
export function previewHeading(question: string, bill: boolean): { size: number; lines: number } {
  const room = FRAME_TOP - HEADING_TOP - (bill ? BILL_LINE : 0);
  const fit = (size: number) => ({ size, lines: Math.max(1, Math.min(3, Math.floor(room / (size * HEADING_LEADING)))) });
  const needs = (size: number) => Math.ceil(question.length / Math.floor(HEADING_WIDTH / (size * CHAR_EM)));
  return [52, 40].map(fit).find((h) => needs(h.size) <= h.lines) ?? fit(32);
}
