// What one checked map event adds to the saved map: a node row or a link row, read back from the statement checkStream let through.
import type { NodeKind, Tier } from "@/lib/domain";
import { parseStatement, stringArg } from "@/lib/map/statements";
import type { StreamEvent } from "@/lib/stream/events";
import type { MapLinkRow, MapNodeRow } from "./persist";

const tierOf = (t: string | null): Tier => (t === "ground_truth" ? "ground_truth" : "tentative");

export type MapRow = { node?: MapNodeRow; link?: MapLinkRow };

export function mapRowOf(e: StreamEvent): MapRow {
  if (e.type !== "statements" || e.target !== "map") return {};
  const p = parseStatement(e.text);
  if (!p) return {};
  if (p.component === "MapNode") {
    const [id, kind, label] = [stringArg(p.args[0]), stringArg(p.args[1]), stringArg(p.args[2])];
    return id !== null && kind !== null && label !== null ? { node: { id, kind: kind as NodeKind, label, tier: tierOf(stringArg(p.args[4])) } } : {};
  }
  if (p.component === "MapLink") {
    const [from, to] = [stringArg(p.args[0]), stringArg(p.args[1])];
    const recordRef = stringArg(p.args[3]);
    return from !== null && to !== null ? { link: { from, to, tier: tierOf(stringArg(p.args[4])), ...(recordRef !== null ? { recordRef } : {}) } } : {};
  }
  return {};
}
