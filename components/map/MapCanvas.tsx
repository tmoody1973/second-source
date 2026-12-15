"use client";
import "@xyflow/react/dist/style.css";
import { Position, ReactFlow, useReactFlow, type EdgeTypes, type NodeTypes } from "@xyflow/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { displayTier, type LinkView, type NodeView } from "@/lib/map/display";
import { layout, NODE_HEIGHT, NODE_WIDTH, type Point } from "@/lib/map/layout";
import { Legend } from "./Legend";
import { useMapContext } from "./map-context";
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

// Clears the status line drawn over the top of the canvas (Workspace's MapStatus); the legend sits below the flow area.
const FIT_PADDING = { top: "56px", right: "24px", bottom: "24px", left: "24px" } as const;

/**
 * Fits the whole map each time it gains boxes, so a first answer and every tap branch land in view (Task 19 review, finding 1),
 * and brings the chosen box into view at the current zoom when the choice changes. Same boxes again: the view stays put.
 */
function Fit({ count, focusId }: { count: number; focusId?: string | null }) {
  const { fitView, getZoom } = useReactFlow();
  const seen = useRef(0);
  useEffect(() => {
    if (!focusId) return;
    const zoom = getZoom();
    void fitView({ nodes: [{ id: focusId }], padding: FIT_PADDING, duration: 0, minZoom: zoom, maxZoom: zoom });
  }, [fitView, getZoom, focusId]);
  useEffect(() => {
    if (count <= seen.current) return;
    seen.current = count;
    void fitView({ padding: FIT_PADDING, duration: 0 });
  }, [fitView, count]);
  return null;
}

const handles = [
  { type: "target" as const, position: Position.Left, x: 0, y: NODE_HEIGHT / 2, width: 1, height: 1 },
  { type: "source" as const, position: Position.Right, x: NODE_WIDTH, y: NODE_HEIGHT / 2, width: 1, height: 1 },
];

export function MapCanvasView({ nodes, links, focusNodeId }: MapCanvasProps) {
  const { selectedNodeId } = useMapContext();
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
        // Every box is a fixed size. Without measured, fitView skips every box rebuilt here since its last resize (xyflow adopts
        // measured from the node it is given), so a tap's refit framed only the new branch.
        measured: { width: NODE_WIDTH, height: NODE_HEIGHT },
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
    <div className="flex h-full w-full flex-col bg-ground">
      <div className="min-h-0 flex-1">
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
          fitViewOptions={{ padding: FIT_PADDING }}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          minZoom={0.2}
        >
          <Fit count={nodes.length} focusId={selectedNodeId ?? focusNodeId} />
        </ReactFlow>
      </div>
      {/* Outside the flow area, as in mockup 01, so it can never cover a box (finding 2). */}
      <div className="shrink-0 px-6 pb-5 pt-2"><Legend /></div>
    </div>
  );
}
