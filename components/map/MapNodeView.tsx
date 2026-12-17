"use client";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import type { NodeView } from "@/lib/map/display";
import { useMapContext } from "./map-context";

export type MapNodeData = { node: NodeView; border: "solid" | "dashed"; [key: string]: unknown };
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

/** One box. A real button: Tab reaches it, Enter or a click chooses it. Dashed border = not backed by a filed record.
 * React Flow turns pointer events off on nodes that are neither selectable nor draggable, so the button turns them back on. */
export function MapNodeView({ data }: NodeProps<MapFlowNode>) {
  const { onSelectNode, selectedNodeId } = useMapContext();
  const { node, border } = data;
  const dropped = node.state === "dropped";
  const selected = node.state === "selected" || (selectedNodeId != null && selectedNodeId === node.id);
  const lead = node.kind === "lead" && !dropped;
  // Selected is a coral border (DESIGN.md); a lead is already coral, so it gets a bone outline outside the box instead.
  const edge = selected && !lead ? "border-coral" : dropped ? "border-dim" : lead ? "border-coral" : "border-bone";
  const tone = `${edge} ${dropped ? "text-mute" : lead ? "bg-coral text-on-light" : "bg-panel text-bone"}`;
  const ring = selected && lead ? "outline outline-2 outline-offset-2 outline-bone" : "";
  const kind = `${KIND_LABEL[node.kind] ?? node.kind}${dropped ? ", dropped" : ""}`;
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} style={hidden} />
      <button
        type="button"
        data-state={selected ? "selected" : (node.state ?? "normal")}
        aria-pressed={selected}
        data-border={border}
        data-kind={node.kind}
        data-node-id={node.id}
        onClick={() => onSelectNode(node.id)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault(); // one call per press: the browser's own click on Enter is suppressed
          onSelectNode(node.id);
        }}
        className={`nodrag nopan pointer-events-auto flex h-full w-full cursor-pointer flex-col justify-center gap-1 rounded-none border-2 px-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral ${border === "dashed" ? "border-dashed" : "border-solid"} ${tone} ${ring}`}
      >
        <span className="line-clamp-2 font-body text-[13px] font-bold leading-tight">{node.label}</span>
        {node.sublabel ? <span className="truncate font-body text-xs">{node.sublabel}</span> : null}
        <span className="font-mono text-xs uppercase tracking-wider">{kind}</span>
      </button>
      <Handle type="source" position={Position.Right} isConnectable={false} style={hidden} />
    </>
  );
}
