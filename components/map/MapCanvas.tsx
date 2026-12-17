"use client";
import "@xyflow/react/dist/style.css";
import { Position, ReactFlow, useReactFlow, useViewportStore, type EdgeTypes, type NodeTypes, type OnMoveStart } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { displayTier, type LinkView, type NodeView } from "@/lib/map/display";
import { branchView, FIT_PADDING, READABLE_ZOOM, zoomToFit } from "@/lib/map/fit";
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

type FitProps = { ids: readonly string[]; focusId?: string | null; streaming: boolean; pannedMidStreamRef: RefObject<boolean> };

/**
 * Fits the map once per growth batch, when the boxes stop streaming in, so the view does not jump per box (finding 1, I1).
 * The whole map is fitted while it stays readable; past that, the tapped box and its new branch, and the rest is a pan away.
 * A pan made while the batch streamed in is kept. The chosen box is brought into view at the current zoom when it changes.
 */
function Fit({ ids, focusId, streaming, pannedMidStreamRef }: FitProps) {
  const { fitView, getZoom, getNodesBounds, setViewport } = useReactFlow();
  const width = useViewportStore((s) => s.width);
  const height = useViewportStore((s) => s.height);
  const fitted = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!focusId) return;
    const zoom = getZoom();
    void fitView({ nodes: [{ id: focusId }], padding: FIT_PADDING, duration: 0, minZoom: zoom, maxZoom: zoom });
  }, [fitView, getZoom, focusId]);
  useEffect(() => {
    if (streaming) pannedMidStreamRef.current = false; // a batch starts
  }, [streaming, pannedMidStreamRef]);
  useEffect(() => {
    if (streaming || width === 0 || height === 0) return; // wait for the batch to end and the canvas to have a size
    const fresh = ids.filter((id) => !fitted.current.has(id));
    if (fresh.length === 0) return;
    fitted.current = new Set(ids);
    if (pannedMidStreamRef.current) {
      pannedMidStreamRef.current = false;
      return;
    }
    if (zoomToFit(getNodesBounds([...ids]), width, height) >= READABLE_ZOOM) {
      void fitView({ padding: FIT_PADDING, duration: 0 });
      return;
    }
    const branch = [...new Set([...(focusId ? [focusId] : []), ...fresh])];
    const tapped = focusId ? getNodesBounds([focusId]) : null;
    void setViewport(branchView(getNodesBounds(branch), tapped, width, height), { duration: 0 });
  }, [fitView, getNodesBounds, setViewport, width, height, ids, focusId, streaming, pannedMidStreamRef]);
  return null;
}

const handles = [
  { type: "target" as const, position: Position.Left, x: 0, y: NODE_HEIGHT / 2, width: 1, height: 1 },
  { type: "source" as const, position: Position.Right, x: NODE_WIDTH, y: NODE_HEIGHT / 2, width: 1, height: 1 },
];

export function MapCanvasView({ nodes, links, focusNodeId }: MapCanvasProps) {
  const { selectedNodeId, streaming = false } = useMapContext();
  const pannedMidStreamRef = useRef(false);
  // React Flow passes the source event only for a person's pan or zoom; a fitView passes null.
  const onMoveStart = useCallback<OnMoveStart>((event) => {
    if (event && streaming) pannedMidStreamRef.current = true;
  }, [streaming]);
  // Boxes already shown keep their place when more arrive.
  const [placed, setPlaced] = useState<ReadonlyMap<string, Point>>(new Map());
  const positions = useMemo(() => layout(nodes, links, placed), [nodes, links, placed]);
  if (placed.size !== positions.size) setPlaced(positions); // remember new boxes (state adjusted while rendering, not in an effect)

  const ids = useMemo(() => nodes.map((n) => n.id), [nodes]);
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
    const drawn = links.flatMap((link, i) => (byId.has(link.from) && byId.has(link.to) ? [{ link, i }] : []));
    const into = new Map<string, number>();
    for (const { link } of drawn) into.set(link.to, (into.get(link.to) ?? 0) + 1);
    const seen = new Map<string, number>();
    return drawn.map(({ link, i }) => {
      const [from, to] = [byId.get(link.from) as NodeView, byId.get(link.to) as NodeView];
      const slot = seen.get(link.to) ?? 0;
      seen.set(link.to, slot + 1);
      const data = { link, fromLabel: from.label, toLabel: to.label, dropped: from.state === "dropped" || to.state === "dropped", slot, slots: into.get(link.to) ?? 1 };
      return { id: `link-${i}`, type: "maplink" as const, source: link.from, target: link.to, data };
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
          fitViewOptions={{ padding: FIT_PADDING, minZoom: READABLE_ZOOM }}
          onMoveStart={onMoveStart}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          minZoom={0.2}
        >
          <Fit ids={ids} focusId={selectedNodeId ?? focusNodeId} streaming={streaming} pannedMidStreamRef={pannedMidStreamRef} />
        </ReactFlow>
      </div>
      {/* Outside the flow area, as in mockup 01, so it can never cover a box (finding 2). */}
      <div className="shrink-0 px-6 pb-5 pt-2"><Legend /></div>
    </div>
  );
}
