"use client";
import { BaseEdge, EdgeLabelRenderer, type Edge, type EdgeProps } from "@xyflow/react";
import { useState } from "react";
import { relationshipLabel, type Relationship } from "@/lib/domain";
import { openableUrl } from "@/components/evidence/SourceChip";
import { formatUsd } from "@/components/evidence/style";
import { isSolid, lineWeight, type LinkView } from "@/lib/map/display";
import type { Point } from "@/lib/map/route";
import { useRecordContext } from "@/lib/records/record-context";

/**
 * `points`: the line's own route (lib/map/route.ts), so no two lines share a stretch. `marker`: where its control sits.
 * `dim`: a box is hovered or focused and this line does not touch it; `lit`: it does.
 */
export type MapEdgeData = { link: LinkView; fromLabel: string; toLabel: string; dropped: boolean; points?: readonly Point[]; marker?: Point; hit?: number; dim?: boolean; lit?: boolean; [key: string]: unknown };
export type MapFlowEdge = Edge<MapEdgeData, "maplink">;

export const INFERRED_TEXT = "Inferred. Needs a check.";
export const NO_RECORD_TEXT = "Record link not available";

/** The filing's own dollars, on a hired line only: a figure on a lobbied_on line would read as money for that bill (review I3). */
const filedAmount = (l: LinkView): string | null =>
  l.relationship === "hired" && l.filedUsd !== undefined ? `${formatUsd(l.filedUsd)}${l.filedKind ? ` ${l.filedKind}` : ""}, whole filing` : null;

/** "From <from> to <to>, <relationship>[, <filed amount>]": the text equivalent of the line (DESIGN.md accessibility). */
export const linkName = (d: MapEdgeData): string =>
  ["From " + d.fromLabel + " to " + d.toLabel, relationshipLabel(d.link.relationship as Relationship), filedAmount(d.link)].filter(Boolean).join(", ");

export const pathOf = (ps: readonly Point[]): string => ps.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");

// A 44px target (DESIGN.md) around a small square on the line: no words on the map's lines (rule 7). Where squares stand closer
// than that, the layout shrinks each target so two never overlap and a click always opens the line it lands on (route.ts).
const control = "nodrag nopan pointer-events-auto flex items-center justify-center bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-coral";

/** Right-angle line. Solid only for one filed record (rule 1); its square opens that filing, a dashed one's says it needs a check. */
export function MapLinkEdge(props: EdgeProps<MapFlowEdge>) {
  const { id, sourceX, sourceY, targetX, targetY, data } = props;
  const { recordFor } = useRecordContext();
  const [note, setNote] = useState<string | null>(null);
  if (!data) return null;
  const points = data.points ?? [{ x: sourceX, y: sourceY }, { x: targetX, y: targetY }];
  const at = data.marker ?? { x: (sourceX + targetX) / 2, y: (sourceY + targetY) / 2 };
  const solid = isSolid(data.link.tier);
  const url = solid ? openableUrl(recordFor(data.link.recordRef)?.url) : null; // the stored record's own url (ruling 5d)
  const name = linkName(data);
  const stroke = data.dropped ? "var(--dim)" : "var(--bone)";
  const square = <span aria-hidden="true" className={`block h-2.5 w-2.5 border-2 ${solid ? "bg-bone" : "bg-ground"} ${data.dropped ? "border-dim" : "border-bone"}`} />;
  const opacity = data.dim ? 0.15 : 1;
  const size = { width: data.hit ?? 44, height: data.hit ?? 44 };
  return (
    <>
      <BaseEdge
        id={id}
        path={pathOf(points)}
        data-tier={solid ? "solid" : "dashed"}
        strokeDasharray={solid ? undefined : "6 6"}
        style={{ stroke, strokeWidth: solid ? lineWeight(data.link.filedUsd) : 2, opacity }} // width carries dollars; hover dims the rest
      />
      <EdgeLabelRenderer>
        <div
          style={{ position: "absolute", transform: `translate(-50%, -50%) translate(${at.x}px, ${at.y}px)`, pointerEvents: "none", opacity }}
          className="flex flex-col items-center"
        >
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer" aria-label={name} title={`${name}. Opens the filing.`} className={control} style={size}>{square}</a>
          ) : (
            <button type="button" aria-label={name} title={name} onClick={() => setNote(solid ? NO_RECORD_TEXT : INFERRED_TEXT)} className={control} style={size}>{square}</button>
          )}
          {note ? <span role="status" className="border border-rule bg-panel px-2 py-0.5 font-body text-xs text-bone">{note}</span> : null}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
