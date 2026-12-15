"use client";
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type Edge, type EdgeProps } from "@xyflow/react";
import { useState } from "react";
import { relationshipLabel, type Relationship } from "@/lib/domain";
import { openableUrl } from "@/components/evidence/SourceChip";
import { isSolid, type LinkView } from "@/lib/map/display";
import { useRecordContext } from "@/lib/records/record-context";

export type MapEdgeData = { link: LinkView; fromLabel: string; toLabel: string; dropped: boolean; [key: string]: unknown };
export type MapFlowEdge = Edge<MapEdgeData, "maplink">;

export const INFERRED_TEXT = "Inferred. Needs a check.";
export const NO_RECORD_TEXT = "Record link not available";

/** "From <from> to <to>, <relationship>[, <amount>]": the text equivalent of the line (DESIGN.md accessibility). */
export const linkName = (d: MapEdgeData): string =>
  ["From " + d.fromLabel + " to " + d.toLabel, relationshipLabel(d.link.relationship as Relationship), d.link.amountLabel].filter(Boolean).join(", ");

const chip = "nodrag nopan pointer-events-auto flex min-h-11 min-w-11 items-center justify-center bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";
const chipText = "border border-rule bg-panel px-2 py-0.5 font-body text-xs text-bone";

/** Right-angle line. Solid only for one filed record (rule 1); the label is the way in to the record or the check. */
export function MapLinkEdge(props: EdgeProps<MapFlowEdge>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data } = props;
  const { recordFor } = useRecordContext();
  const [note, setNote] = useState<string | null>(null);
  if (!data) return null;
  const [path, labelX, labelY] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 0 });
  const solid = isSolid(data.link.tier);
  const url = solid ? openableUrl(recordFor(data.link.recordRef)?.url) : null; // the stored record's own url (ruling 5d)
  const name = linkName(data);
  const text = [relationshipLabel(data.link.relationship as Relationship), data.link.amountLabel].filter(Boolean).join(" · ");
  const body = <span className={`${chipText} ${data.dropped ? "text-mute" : ""}`}>{text}</span>;
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        data-tier={solid ? "solid" : "dashed"}
        strokeDasharray={solid ? undefined : "6 6"}
        style={{ stroke: data.dropped ? "var(--dim)" : "var(--bone)", strokeWidth: 2 }}
      />
      <EdgeLabelRenderer>
        <div
          style={{ position: "absolute", transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, pointerEvents: "none" }}
          className="flex flex-col items-center"
        >
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer" aria-label={name} className={chip}>{body}</a>
          ) : (
            <button type="button" aria-label={name} onClick={() => setNote(solid ? NO_RECORD_TEXT : INFERRED_TEXT)} className={chip}>{body}</button>
          )}
          {note ? <span role="status" className="border border-rule bg-panel px-2 py-0.5 font-body text-xs text-bone">{note}</span> : null}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
