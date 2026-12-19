"use client";
import "@xyflow/react/dist/style.css";
import { Position, ReactFlow, ReactFlowProvider, useReactFlow, useViewportStore, type EdgeTypes, type NodeTypes, type OnMoveStart } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { displayTier, withFiledNames, type LinkView, type NodeView } from "@/lib/map/display";
import { branchView, FIT_PAD, FIT_PADDING, READABLE_ZOOM, streamStartView, zoomToFit } from "@/lib/map/fit";
import { SHEET_PEEK_CSS } from "@/lib/workspace/sheet-snap";
import { BOX_H, BOX_W, isRankedMap, mapScene, type Point } from "@/lib/map/layout";
import { figureLine, figureLit } from "@/lib/map/figure-lit";
import { boxAliases, lineSuffixes, namedLabel } from "@/lib/map/names";
import { usePlain } from "@/lib/plain/wording-context";
import { Legend } from "./Legend";
import { useMapContext } from "./map-context";
import { linkName, MapLinkEdge, type MapFlowEdge } from "./MapLinkEdge";
import { similarKey } from "./SimilarDecision";
import { MapMoreView, MapNodeView, type MapFlowNode, type MapMoreNode } from "./MapNodeView";

const nodeTypes: NodeTypes = { mapnode: MapNodeView, mapmore: MapMoreView };
const edgeTypes: EdgeTypes = { maplink: MapLinkEdge };

export type MapCanvasProps = {
  nodes: readonly NodeView[];
  links: readonly LinkView[];
  focusNodeId?: string;
  layout?: "free" | "path"; // ponytail: both lay out left to right; "path" gets its own treatment with PathView
};

/** `ranked`: a bill question's ranked map (decision 039), which opens on its top-left corner, the top of the ranking. */
/** `cover`: px of the map's area a phone's sheet hides (0 on desktop); `below`: px of the map's area under the canvas (legend row). */
/** `movedRef`: true once the person pans or zooms after the chosen box was brought into view (the map is theirs from then on). */
type FitProps = { ids: readonly string[]; focusId?: string | null; streaming: boolean; pannedMidStreamRef: RefObject<boolean>; ranked?: boolean; cover?: number; below?: () => number; movedRef?: RefObject<boolean> };

/** How far a phone's settled sheet reaches up over the canvas itself, in px. */
const overOf = (cover: number, below?: () => number) => Math.max(0, cover - (below?.() ?? 0));
/** The fit padding, with the part of the canvas under a phone's sheet added at the bottom (FIT_PADDING itself when none). */
const padFor = (over: number) => (over === 0 ? FIT_PADDING : { ...FIT_PADDING, bottom: `${FIT_PAD.bottom + over}px` as const });

/**
 * Fits the map once per growth batch, when the boxes stop streaming in, so the view does not jump per box (finding 1, I1).
 * The whole map is fitted while it stays readable; past that, the tapped box and its new branch, and the rest is a pan away.
 * A pan made while the batch streamed in is kept. The chosen box is brought into view at the current zoom when it changes.
 */
function Fit({ ids, focusId, streaming, pannedMidStreamRef, ranked = false, cover = 0, below, movedRef }: FitProps) {
  const { fitView, getZoom, getNodesBounds, setViewport } = useReactFlow();
  const width = useViewportStore((s) => s.width);
  const height = useViewportStore((s) => s.height);
  const fitted = useRef<ReadonlySet<string>>(new Set());
  // Brought into view once per choice, and again when a phone's sheet settles at another height over it, until the person moves
  // the map themselves. Desktop has no sheet (cover stays 0), so there it is once per choice, as before.
  const focused = useRef<{ id: string | null; cover: number }>({ id: null, cover: 0 });
  useEffect(() => {
    const was = focused.current;
    const id = focusId ?? null;
    if (was.id === id && (was.cover === cover || movedRef?.current)) return;
    focused.current = { id, cover };
    if (!focusId) return;
    if (movedRef) movedRef.current = false;
    const zoom = getZoom();
    // A phone's sheet rises to half in the same render as the choice, so the box lands in the part of the map still in view.
    void fitView({ nodes: [{ id: focusId }], padding: padFor(overOf(cover, below)), duration: 0, minZoom: zoom, maxZoom: zoom });
  }, [fitView, getZoom, focusId, cover, below, movedRef]);
  useEffect(() => {
    if (streaming) pannedMidStreamRef.current = false; // a batch starts
  }, [streaming, pannedMidStreamRef]);
  // A first answer streaming onto a fresh canvas is held at reading zoom from the layout's corner, so boxes appear in place.
  const started = useRef(false);
  useEffect(() => {
    if (!streaming || started.current || fitted.current.size > 0 || ids.length === 0) return;
    started.current = true;
    void setViewport(streamStartView(), { duration: 0 });
  }, [streaming, ids.length, setViewport]);
  useEffect(() => {
    if (streaming || width === 0 || height === 0) return; // wait for the batch to end and the canvas to have a size
    const fresh = ids.filter((id) => !fitted.current.has(id));
    if (fresh.length === 0) return;
    fitted.current = new Set(ids);
    if (pannedMidStreamRef.current) {
      pannedMidStreamRef.current = false;
      return;
    }
    const over = overOf(cover, below);
    const shown = height - over; // the canvas a phone's sheet leaves in view (all of it on desktop)
    // A ranked bill map (about 25 boxes, decision 039) is no exception: past the 12px floor it opens on its top-left corner, the
    // bill and the top of the ranking, at reading zoom, and the rest is a pan or Fit map away.
    if (zoomToFit(getNodesBounds([...ids]), width, shown) >= READABLE_ZOOM) {
      void fitView({ padding: padFor(over), duration: 0, maxZoom: READABLE_ZOOM }); // never enlarged past reading size (T30a)
      return;
    }
    // The server's completion comes in a later batch than the model's boxes (live CHIPS run): without a tapped box, a ranked map
    // frames the whole map from its corner, never the new batch at the bottom of the ranking.
    const branch = ranked && !focusId ? [...ids] : [...new Set([...(focusId ? [focusId] : []), ...fresh])];
    const tapped = focusId ? getNodesBounds([focusId]) : null;
    void setViewport(branchView(getNodesBounds(branch), tapped, width, shown), { duration: 0 });
  }, [fitView, getNodesBounds, setViewport, width, height, ids, focusId, streaming, pannedMidStreamRef, ranked, cover, below]);
  return null;
}

/** "Fit map" (T30a): the whole map back in view after a pan or zoom, never below the reading zoom (DESIGN.md's 12px floor). */
function FitButton() {
  const { fitView } = useReactFlow();
  return (
    <button
      type="button"
      onClick={() => void fitView({ padding: FIT_PADDING, minZoom: READABLE_ZOOM, maxZoom: READABLE_ZOOM, duration: 300 })}
      className="min-h-11 shrink-0 border-2 border-bone bg-panel px-3 font-mono text-xs uppercase tracking-wider text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
    >
      Fit map
    </button>
  );
}

const handles = [
  { type: "target" as const, position: Position.Left, x: 0, y: BOX_H / 2, width: 1, height: 1 },
  { type: "source" as const, position: Position.Right, x: BOX_W, y: BOX_H / 2, width: 1, height: 1 },
];
const MORE_H = 44;

/** How long the map settles after boxes move: the glide (360ms) and the lines' fade back (240ms), in app/globals.css. */
const SETTLE_MS = 700;

/** "id:x,y" for every box: a stable value to tell whether the positions changed. */
const signature = (m: ReadonlyMap<string, Point>) => [...m].map(([id, p]) => `${id}:${p.x},${p.y}`).join("|");

export function MapCanvasView({ nodes: typed, links: drawn, focusNodeId }: MapCanvasProps) {
  const { selectedNodeId, streaming = false, onShown, similar, figure, onClearFigure, sheet } = useMapContext();
  // The map's area under the canvas (figure line, legend and Fit map row): a phone's sheet covers that first.
  const rootRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<HTMLDivElement>(null);
  const below = useCallback(() => (rootRef.current?.offsetHeight ?? 0) - (flowRef.current?.offsetHeight ?? 0), []);
  const plain = usePlain();
  // A similar-name line the person said is not the same is hidden (decision 039); both boxes stay.
  const links = useMemo(() => (similar ? drawn.filter((l) => similar.decided.get(similarKey(l)) !== "reject") : drawn), [drawn, similar]);
  // A box is named as its filing names it where a solid line carries the name: the model's label is only the fallback.
  const nodes = useMemo(() => withFiledNames(typed, links), [typed, links]);
  const pannedMidStreamRef = useRef(false);
  // Fit frames every map, a saved one included (T30a). React Flow's own fitView centred a map too big for the screen, so its
  // subject, the top-left box, sat above the canvas; it also ran again whenever `streaming` turned false.
  // React Flow passes the source event only for a person's pan or zoom; a fitView passes null.
  const movedRef = useRef(false); // a person's pan or zoom since the chosen box was brought into view (Fit)
  const onMoveStart = useCallback<OnMoveStart>((event) => {
    if (event) movedRef.current = true;
    if (event && streaming) pannedMidStreamRef.current = true;
  }, [streaming]);

  // Boxes a person has opened show the lobbyists listed under them (rule 5). State adjusted while rendering, not in an effect.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const chosen = [selectedNodeId, focusNodeId].filter((id): id is string => id != null && !opened.has(id));
  if (chosen.length > 0) setOpened(new Set([...opened, ...chosen]));
  const [allOrgs, setAllOrgs] = useState(false);
  const [hover, setHover] = useState<string | null>(null);

  // While boxes stream in, the ones already drawn keep their place; once the stream ends the map is ranked again.
  const [placed, setPlaced] = useState<ReadonlyMap<string, Point>>(new Map());
  const scene = useMemo(
    () => mapScene(nodes, links, { opened, allOrgs, placed: streaming ? placed : undefined }),
    [nodes, links, opened, allOrgs, streaming, placed],
  );
  const now = useMemo(() => new Map(scene.boxes.map((b) => [b.id, { x: b.x, y: b.y }])), [scene]);
  // A box already drawn moving (the re-rank when a stream ends, "+ N more") settles the map: globals.css glides the boxes and
  // hides the lines, which take the new routes at once, until the boxes arrive.
  const [settling, setSettling] = useState(false);
  if (signature(now) !== signature(placed)) {
    const moved = [...now].some(([id, p]) => {
      const was = placed.get(id);
      return was !== undefined && (was.x !== p.x || was.y !== p.y);
    });
    setPlaced(now);
    if (moved) setSettling(true);
  }
  useEffect(() => {
    if (!settling) return;
    const t = setTimeout(() => setSettling(false), SETTLE_MS);
    return () => clearTimeout(t);
  }, [settling]);

  const shown = scene.boxes.reduce((n, b) => n + 1 + b.merged.length, 0);
  useEffect(() => onShown?.(shown), [onShown, shown]);
  useEffect(() => () => onShown?.(null), [onShown]);

  const ids = useMemo(() => scene.boxes.map((b) => b.id), [scene]);
  // A pressed panel figure (Task 30b, item 6) lights its own filings' lines and their boxes; while it is on, hover lights nothing.
  const fig = useMemo(() => (figure ? figureLit(scene, figure.refs) : null), [figure, scene]);
  const figOn = fig !== null && fig.boxes.size > 0;
  const lit = useMemo(() => {
    if (figOn) return fig.boxes;
    if (!hover) return null;
    const on = new Set([hover]);
    for (const r of scene.routes) if (r.from === hover || r.to === hover) [r.from, r.to].forEach((id) => on.add(id));
    return on;
  }, [hover, scene, figOn, fig]);

  // Concern 6: where a name repeats (one company's client records), each box's and each line's accessible name is still its own.
  const aliases = useMemo(() => boxAliases(scene.boxes.map((b) => ({ id: b.id, label: b.node.label }))), [scene]);
  // Decision 040: a line Not the same hides leaves with its receipt, so its going is said here, in a polite live region.
  const hiddenSaid = useMemo(() => {
    const last = [...(similar?.decided ?? [])].reverse().find(([, d]) => d === "reject")?.[0];
    const line = last ? drawn.find((l) => similarKey(l) === last) : undefined;
    if (!line) return "";
    const name = (id: string) => namedLabel(nodes.find((n) => n.id === id)?.label ?? id, aliases.get(id));
    return `Line hidden: you said ${name(line.from)} and ${name(line.to)} are not the same. Both boxes stay on the map.`;
  }, [similar, drawn, nodes, aliases]);

  const flowNodes = useMemo<(MapFlowNode | MapMoreNode)[]>(() => {
    const boxes: MapFlowNode[] = scene.boxes.map((box) => ({
      id: box.id,
      type: "mapnode",
      position: { x: box.x, y: box.y },
      width: BOX_W,
      height: BOX_H,
      // Every box is a fixed size. Without measured, fitView skips every box rebuilt here since its last resize (xyflow adopts
      // measured from the node it is given), so a tap's refit framed only the new branch.
      measured: { width: BOX_W, height: BOX_H },
      handles,
      data: { node: box.node, box, alias: aliases.get(box.id), border: displayTier(box.node, links) === "ground_truth" ? "solid" : "dashed", dim: lit != null && !lit.has(box.id), onHover: setHover },
    }));
    const m = scene.more;
    if (!m) return boxes;
    const more: MapMoreNode = {
      id: "more-organizations",
      type: "mapmore",
      position: { x: m.x, y: m.y },
      width: BOX_W,
      height: MORE_H,
      measured: { width: BOX_W, height: MORE_H },
      data: { hidden: m.hidden, expanded: m.expanded, onToggle: () => setAllOrgs((v) => !v) },
    };
    return [...boxes, more];
  }, [scene, links, lit, aliases]);

  const flowEdges = useMemo<MapFlowEdge[]>(() => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const arrival = new Map(nodes.map((n, i) => [n.id, i]));
    const label = (id: string) => namedLabel((byId.get(id) as NodeView).label, aliases.get(id));
    const base = scene.routes.map((r) => ({ link: r.link, fromLabel: label(r.link.from), toLabel: label(r.link.to), dropped: false }));
    const suffixes = lineSuffixes(base.map((d) => ({ ...d.link, name: linkName(d) })));
    return scene.routes.map((r, i) => {
      const other = r.start === r.from ? r.to : r.from;
      // the line draws in from the box that was there first toward the one that just arrived
      const reverse = (arrival.get(r.start) ?? 0) > (arrival.get(other) ?? 0);
      const [from, to] = [byId.get(r.link.from) as NodeView, byId.get(r.link.to) as NodeView];
      const touches = figOn ? fig.lines.has(r.key) : hover != null && (r.from === hover || r.to === hover);
      const data = {
        link: r.link, fromLabel: label(r.link.from), toLabel: label(r.link.to), suffix: suffixes[i] || undefined, dropped: from.state === "dropped" || to.state === "dropped",
        points: reverse ? [...r.points].reverse() : r.points, marker: r.marker, hit: r.hit, dim: (figOn || hover != null) && !touches, lit: touches,
      };
      return { id: r.key, type: "maplink" as const, source: r.from, target: r.to, data };
    });
  }, [nodes, scene, hover, aliases, figOn, fig]);

  return (
    <ReactFlowProvider>
    <div ref={rootRef} className={`flex h-full w-full flex-col bg-ground${settling ? " map-settling" : ""}`}>
      <div ref={flowRef} className="min-h-0 flex-1">
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onMoveStart={onMoveStart}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          minZoom={0.2}
        >
          <Fit ids={ids} focusId={selectedNodeId ?? focusNodeId} streaming={streaming} pannedMidStreamRef={pannedMidStreamRef} ranked={isRankedMap(typed)} cover={sheet?.cover} below={below} movedRef={movedRef} />
        </ReactFlow>
      </div>
      <p aria-live="polite" data-similar-announce className="sr-only">{hiddenSaid}</p>
      {/* Outside the flow area, as in mockup 01, so neither can cover a box (finding 2). */}
      <div className={`flex shrink-0 items-center gap-3 px-6 ${fig ? "pt-2" : ""}`}>
        <p aria-live="polite" aria-atomic="true" data-figure-line className="m-0 min-w-0 flex-1 text-[13px] text-bone">{fig && figure ? figureLine(fig, figure.what, plain) : ""}</p>
        {fig && onClearFigure ? (
          <button type="button" onClick={onClearFigure} className="min-h-11 shrink-0 border-2 border-bone bg-panel px-3 font-mono text-xs uppercase tracking-wider text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">
            Clear
          </button>
        ) : null}
      </div>
      {/* On a phone the row sits above the sheet's peek strip and the home bar (phone plan Task 2). */}
      <div className="flex shrink-0 items-end gap-4 px-6 pb-5 pt-2" style={sheet ? { paddingBottom: `calc(1.25rem + ${SHEET_PEEK_CSS})` } : undefined}>
        <div className="min-w-0 flex-1"><Legend /></div>
        <FitButton />
      </div>
    </div>
    </ReactFlowProvider>
  );
}
