"use client";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { formatUsd } from "@/components/evidence/style";
import type { NodeView } from "@/lib/map/display";
import { TOP_ORGS, type MapBox } from "@/lib/map/layout";
import { openableUrl } from "@/components/evidence/SourceChip";
import { useRecordContext } from "@/lib/records/record-context";
import { useMapContext } from "./map-context";
import { useWords } from "@/lib/plain/wording-context";

/** `dim`: another box is hovered or focused and this one is not connected to it. `onHover`: that box changes. `alias`: what its
 *  accessible name adds when another box has the same label, "client record 213615" (lib/map/names.ts, concern 6). */
export type MapNodeData = { node: NodeView; border: "solid" | "dashed"; box?: MapBox; alias?: string; dim?: boolean; onHover?: (id: string | null) => void; [key: string]: unknown };
export type MapFlowNode = Node<MapNodeData, "mapnode">;

const KIND_LABEL: Record<string, string> = {
  organization: "Organization",
  member: "Member of Congress",
  lobbyist: "Lobbyist",
  lobbying_firm: "Lobbying firm",
  committee: "Committee",
  bill: "Bill",
  lead: "Lead",
};

const hidden = { opacity: 0, pointerEvents: "none" as const };

/** "37 forms across 3 records with similar names; 1 not drawn": the family's own counts (rules review I6), never a claim that the
 *  records are one organization. */
export const familyNote = (n: Pick<NodeView, "familyForms" | "familyRecords" | "notDrawn">): string => {
  const forms = n.familyForms ?? 0;
  const head = `${forms} ${forms === 1 ? "form" : "forms"} across ${n.familyRecords ?? 0} records with similar names`;
  return n.notDrawn ? `${head}; ${n.notDrawn} not drawn` : head;
};

/** One box. A real button: Tab reaches it, Enter or a click chooses it. Dashed border = not backed by a filed record.
 * React Flow turns pointer events off on nodes that are neither selectable nor draggable, so the button turns them back on. */
export function MapNodeView({ data }: NodeProps<MapFlowNode>) {
  const { onSelectNode, selectedNodeId } = useMapContext();
  const { recordFor } = useRecordContext();
  const w = useWords();
  const { node, border, box, alias, dim, onHover } = data;
  const dropped = node.state === "dropped";
  const selected = node.state === "selected" || (selectedNodeId != null && selectedNodeId === node.id);
  const lead = node.kind === "lead" && !dropped;
  // Selected is a coral border (DESIGN.md); a lead is already coral, so it gets a bone outline outside the box instead.
  // Hover dims the other boxes by colour, never opacity, so their text keeps 4.5:1: mute on panel (quality review 9). A lead
  // keeps its coral fill and dark text; only its border dims.
  const edge = dim ? "border-dim" : selected && !lead ? "border-coral" : dropped ? "border-dim" : lead ? "border-coral" : "border-bone";
  const tone = `${edge} ${dropped ? "text-mute" : lead ? "bg-coral text-on-light" : dim ? "bg-panel text-mute" : "bg-panel text-bone"}`;
  const ring = selected && lead ? "outline outline-2 outline-offset-2 outline-bone" : "";
  const inHouse = box?.inHouse === true;
  const kind = `${w(inHouse ? "Organization" : (KIND_LABEL[node.kind] ?? node.kind))}${dropped ? ", dropped" : ""}`;
  const folded = box && box.folded > 0 ? `${box.folded} ${box.folded === 1 ? "lobbyist" : "lobbyists"}` : null;
  // Dollars sit in the organization's box (rule 7), counted from its own filings. The model's sublabel never sits in that slot, and
  // an organization never shows one at all, so model words cannot pass for a figure the code computed (review I3).
  const isOrg = box ? box.column === 1 : node.kind === "organization";
  // The figure says what it adds up: its kind and how many of the drawn filings (review I4; the legend says "only the filings drawn").
  // Its scope is said in words, "on the 1 filing shown here", so it never reads as the panel's total for every filing (Task 32).
  const scope = `on the ${box?.amountFilings} ${box?.amountFilings === 1 ? "filing" : "filings"} shown here`;
  const figure = box?.amountUsd != null ? w(`${formatUsd(box.amountUsd)}${box.amountKind ? ` ${box.amountKind}` : ""}, ${scope}`) : null;
  const sublabel = isOrg ? null : (node.sublabel ?? null);
  // Ruling 1 (decision 039): a name family's last drawn box says how many of its records, counted from the forms, are not drawn.
  const note = box?.familyEnd ? familyNote(node) : null;
  const noteId = useId();
  // A name past two lines is cut by the clamp; then the full name shows beside the box on keyboard focus (Task 30b, d).
  const nameRef = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const el = nameRef.current;
    if (el) setCut(el.scrollHeight > el.clientHeight + 1);
  }, [node.label]);
  // The In-house tag opens the box's own filing. A link cannot sit inside a button, so it is the button's sibling, over its corner.
  const ownUrl = inHouse && box?.inHouseRef ? openableUrl(recordFor(box.inHouseRef)?.url) : null;
  return (
    <div className="relative h-full w-full">
      <Handle type="target" position={Position.Left} isConnectable={false} style={hidden} />
      <button
        type="button"
        data-state={selected ? "selected" : (node.state ?? "normal")}
        aria-pressed={selected}
        data-border={border}
        data-kind={node.kind}
        data-node-id={node.id}
        data-in-house={inHouse || undefined}
        aria-describedby={note ? noteId : undefined}
        title={[node.label, figure ? w(`${figure}, whole filings, all issues`) : null, sublabel].filter(Boolean).join(". ")}
        onClick={() => onSelectNode(node.id)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault(); // one call per press: the browser's own click on Enter is suppressed
          onSelectNode(node.id);
        }}
        onPointerMove={() => onHover?.(node.id)} // not mouseenter: a box the map slides under a still pointer stays unlit (T30a)
        onMouseLeave={() => onHover?.(null)}
        onFocus={() => onHover?.(node.id)}
        onBlur={() => onHover?.(null)}
        className={`peer map-box-in nodrag nopan pointer-events-auto flex h-full w-full cursor-pointer flex-col gap-1 rounded-none ${ownUrl ? "justify-between py-1.5" : "justify-center"} border-2 px-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral ${border === "dashed" ? "border-dashed" : "border-solid"} ${tone} ${ring}`}
        data-dim={dim ? "true" : undefined}
      >
        <span ref={nameRef} data-box-name className="line-clamp-2 shrink-0 break-words font-body text-[13px] font-bold leading-tight">{node.label}{alias ? <span className="sr-only">, {alias}</span> : null}</span>
        {figure ? <span className="font-body text-xs leading-tight">{figure}</span> : null}
        {sublabel ? <span className="truncate font-body text-xs italic text-mute">{sublabel}</span> : null}
        {/* One line: beside an In-house tag the kind is set tighter, so "COMPANY OR GROUP" never wraps under it (Task 30b, g). */}
        <span data-kind-row className={`flex items-center gap-2 whitespace-nowrap font-mono text-xs uppercase ${inHouse ? "tracking-normal" : "tracking-wider"}`}>
          <span>{kind}</span>
          {inHouse && !ownUrl ? <span className="border border-current px-1">In-house</span> : null}
          {folded ? <span className="truncate normal-case tracking-normal">· {folded}</span> : null}
          {/* The In-house link sits over this room, at the box's foot, so it never covers the kind line (T30a). */}
          {ownUrl ? <span data-tag-room aria-hidden="true" className="invisible ml-auto shrink-0 border border-current px-1">In-house</span> : null}
        </span>
      </button>
      {ownUrl ? (
        <a
          href={ownUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`In-house filing for ${node.label}. Opens the filing.`}
          title="In-house: the organization files for itself. Opens the filing."
          className={`nodrag nopan pointer-events-auto absolute bottom-2 right-2 phone:bottom-0 phone:right-0 phone:inline-flex phone:min-h-11 phone:min-w-11 phone:items-center phone:justify-center border border-current bg-panel px-1 font-mono text-xs uppercase tracking-wider text-bone underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral`}
        >
          In-house
        </a>
      ) : null}
      {cut ? (
        <span data-full-name aria-hidden="true" className="pointer-events-none absolute bottom-full left-0 z-10 mb-1 hidden w-max max-w-[320px] border-2 border-bone bg-ground px-2 py-1 font-body text-[13px] font-bold leading-tight text-bone peer-focus-visible:block">
          {node.label}
        </span>
      ) : null}
      {note ? <p id={noteId} data-family-note className={`m-0 absolute left-0 top-full mt-0.5 w-full font-body text-xs leading-[14px] text-mute`}>{note}</p> : null}
      <Handle type="source" position={Position.Right} isConnectable={false} style={hidden} />
    </div>
  );
}

export type MapMoreData = { hidden: number; expanded: boolean; onToggle: () => void; [key: string]: unknown };
export type MapMoreNode = Node<MapMoreData, "mapmore">;

/** "+ N more" under the organizations: the rest of them, smaller by reported dollars, a press away (rule 4). */
export function MapMoreView({ data }: NodeProps<MapMoreNode>) {
  return (
    <button
      type="button"
      aria-expanded={data.expanded}
      onClick={data.onToggle}
      className="nodrag nopan pointer-events-auto h-full w-full cursor-pointer rounded-none border-2 border-bone bg-ground px-3 text-left font-mono text-xs uppercase tracking-wider text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
    >
      {data.expanded ? `Show the top ${TOP_ORGS} only` : `+ ${data.hidden} more ${data.hidden === 1 ? "organization" : "organizations"}`}
    </button>
  );
}
