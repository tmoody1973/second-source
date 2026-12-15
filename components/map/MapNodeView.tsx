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

/** One box. A real button: Tab reaches it, Enter or a click chooses it. Dashed border = not backed by a filed record. */
export function MapNodeView({ data }: NodeProps<MapFlowNode>) {
  const { onSelectNode } = useMapContext();
  const { node, border } = data;
  const dropped = node.state === "dropped";
  const selected = node.state === "selected";
  const lead = node.kind === "lead" && !dropped;
  const tone = dropped ? "border-dim text-mute" : lead ? "border-coral bg-coral text-on-light" : "border-bone bg-panel text-bone";
  const ring = selected ? "border-coral" : "";
  const kind = `${KIND_LABEL[node.kind] ?? node.kind}${dropped ? ", dropped" : ""}`;
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} style={hidden} />
      <button
        type="button"
        data-state={node.state ?? "normal"}
        data-border={border}
        data-kind={node.kind}
        onClick={() => onSelectNode(node.id)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault(); // one call per press: the browser's own click on Enter is suppressed
          onSelectNode(node.id);
        }}
        className={`nodrag nopan flex h-full w-full cursor-pointer flex-col justify-center gap-1 rounded-none border-2 px-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral ${border === "dashed" ? "border-dashed" : "border-solid"} ${tone} ${ring}`}
      >
        <span className="line-clamp-2 font-body text-[13px] font-bold leading-tight">{node.label}</span>
        {node.sublabel ? <span className="truncate font-body text-xs">{node.sublabel}</span> : null}
        <span className="font-mono text-xs uppercase tracking-wider">{kind}</span>
      </button>
      <Handle type="source" position={Position.Right} isConnectable={false} style={hidden} />
    </>
  );
}
