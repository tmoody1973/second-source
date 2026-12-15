"use client";
import "@xyflow/react/dist/style.css";
import { Panel, Position, ReactFlow, useReactFlow, type EdgeTypes, type NodeTypes } from "@xyflow/react";
import { useEffect, useMemo, useState } from "react";
import { displayTier, type LinkView, type NodeView } from "@/lib/map/display";
import { layout, NODE_HEIGHT, NODE_WIDTH, type Point } from "@/lib/map/layout";
import { Legend } from "./Legend";
import { MapLinkEdge, type MapFlowEdge } from "./MapLinkEdge";
import { MapNodeView, type MapFlowNode } from "./MapNodeView";

const nodeTypes: NodeTypes = { mapnode: MapNodeView };
const edgeTypes: EdgeTypes = { maplink: MapLinkEdge };

export type MapCanvasProps = {
  nodes: readonly NodeView[];
  links: readonly LinkView[];
  focusNodeId?: string;
  layout?: "free" | "path"; // ponytail: both lay out left to right; "path" gets its own treatment with PathView
};

function Focus({ id }: { id: string }) {
  const { fitView } = useReactFlow();
  useEffect(() => {
    void fitView({ nodes: [{ id }], duration: 0, maxZoom: 1 });
  }, [fitView, id]);
  return null;
}

const handles = [
  { type: "target" as const, position: Position.Left, x: 0, y: NODE_HEIGHT / 2, width: 1, height: 1 },
  { type: "source" as const, position: Position.Right, x: NODE_WIDTH, y: NODE_HEIGHT / 2, width: 1, height: 1 },
];

export function MapCanvasView({ nodes, links, focusNodeId }: MapCanvasProps) {
  // Boxes already shown keep their place when more arrive.
  const [placed, setPlaced] = useState<ReadonlyMap<string, Point>>(new Map());
  const positions = useMemo(() => layout(nodes, links, placed), [nodes, links, placed]);
  if (placed.size !== positions.size) setPlaced(positions); // remember new boxes (state adjusted while rendering, not in an effect)

  const flowNodes = useMemo<MapFlowNode[]>(
    () =>
      nodes.map((node) => ({
        id: node.id,
        type: "mapnode",
        position: positions.get(node.id) ?? { x: 0, y: 0 },
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        handles,
        data: { node, border: displayTier(node, links) === "ground_truth" ? "solid" : "dashed" },
      })),
    [nodes, links, positions],
  );
  const flowEdges = useMemo<MapFlowEdge[]>(() => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    return links.flatMap((link, i) => {
      const [from, to] = [byId.get(link.from), byId.get(link.to)];
      if (!from || !to) return [];
      const data = { link, fromLabel: from.label, toLabel: to.label, dropped: from.state === "dropped" || to.state === "dropped" };
      return [{ id: `link-${i}`, type: "maplink" as const, source: link.from, target: link.to, data }];
    });
  }, [nodes, links]);

  return (
    <div className="h-full w-full bg-ground">
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        minZoom={0.2}
      >
        <Panel position="bottom-left"><Legend /></Panel>
        {focusNodeId ? <Focus id={focusNodeId} /> : null}
      </ReactFlow>
    </div>
  );
}
