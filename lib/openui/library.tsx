"use client";

// The map group of the OpenUI library: React renderers around the one set of props in lib/map/schema.ts.
// The evidence group (Task 13) follows the map group. Later tasks add the panel and testing groups.
import { createLibrary, defineComponent, useIsStreaming, type ComponentRenderProps, type ElementNode } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { CareerLine } from "@/components/evidence/CareerLine";
import { CouldNotCheck } from "@/components/evidence/CouldNotCheck";
import { FilingCard } from "@/components/evidence/FilingCard";
import { Ledger } from "@/components/evidence/Ledger";
import { MemberCard } from "@/components/evidence/MemberCard";
import { NoRecords } from "@/components/evidence/NoRecords";
import { PeerComparison } from "@/components/evidence/PeerComparison";
import { SourceChip } from "@/components/evidence/SourceChip";
import { StatTile } from "@/components/evidence/StatTile";
import { Timeline } from "@/components/evidence/Timeline";
import { MapCanvasView } from "@/components/map/MapCanvas";
import * as ev from "@/lib/openui/evidence-schema";
import type { LinkView, NodeView } from "@/lib/map/display";
import { LAYOUTS, MapCanvas as CanvasSpec, MapLink as LinkSpec, MapNode as NodeSpec, mapLinkProps, mapNodeProps } from "@/lib/map/schema";
import { useMemo, type ReactElement } from "react";

export const MAX_NEW_NODES_RULE = "At most 12 new nodes per reply";

const NullRender = () => null; // MapCanvas draws its own nodes and links; these two are never rendered alone.

export const MapNode = defineComponent({ name: "MapNode", description: NodeSpec.description, props: mapNodeProps, component: NullRender });
export const MapLink = defineComponent({ name: "MapLink", description: LinkSpec.description, props: mapLinkProps, component: NullRender });

// The model writes `null` for a prop it leaves out; the schemas say "absent".
const clean = (props: Record<string, unknown>) => Object.fromEntries(Object.entries(props).filter(([, v]) => v !== null && v !== undefined));
const isElement = (v: unknown): v is ElementNode => typeof v === "object" && v !== null && (v as ElementNode).type === "element";

function read<T>(values: unknown, schema: z.ZodType<T>, typeName: string): T[] {
  if (!Array.isArray(values)) return [];
  return values.flatMap((v) => {
    if (!isElement(v) || v.typeName !== typeName) return [];
    const parsed = schema.safeParse(clean(v.props));
    return parsed.success ? [parsed.data] : [];
  });
}

function MapCanvasRenderer({ props }: ComponentRenderProps<{ nodes: unknown; links: unknown; focusNodeId?: string; layout?: "free" | "path" }>) {
  const nodes = useMemo<NodeView[]>(() => read(props.nodes, mapNodeProps, "MapNode"), [props.nodes]);
  const links = useMemo<LinkView[]>(() => read(props.links, mapLinkProps, "MapLink"), [props.links]);
  return <MapCanvasView nodes={nodes} links={links} focusNodeId={props.focusNodeId ?? undefined} layout={props.layout ?? undefined} />;
}

export const MapCanvas = defineComponent({
  name: "MapCanvas",
  description: CanvasSpec.description,
  props: z.object({ nodes: z.array(NodeSpec.ref), links: z.array(LinkSpec.ref), focusNodeId: z.string().optional(), layout: z.enum(LAYOUTS).optional() }),
  component: MapCanvasRenderer,
});

export const mapUiLibrary = createLibrary({ components: [MapNode, MapLink, MapCanvas], root: "MapCanvas" });

/** The system prompt for the map group. The cap is also enforced in code by checkStream. */
export const mapPrompt = (): string => mapUiLibrary.prompt({ additionalRules: [MAX_NEW_NODES_RULE] });

// ---- Evidence group ----

// The model writes `null` for a prop it leaves out, at any depth; the schemas say "absent".
const dropNulls = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(dropNulls) : v !== null && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== undefined).map(([k, x]) => [k, dropNulls(x)])) : v;

/** One renderer for every evidence component: parse against the schema; props that do not fit show "Could not show this item" once the reply is complete. */
function evidence<T extends object>(name: string, description: string, props: z.ZodType<T>, Component: (p: T) => ReactElement) {
  const Renderer = ({ props: raw }: ComponentRenderProps<Record<string, unknown>>) => {
    const streaming = useIsStreaming(); // react-lang 1.3.0: true while the Renderer's isStreaming prop is set
    const parsed = props.safeParse(dropNulls(raw));
    if (parsed.success) return <Component {...parsed.data} />;
    // A half-written item fails the schema while it streams: wait. Once the reply is complete, say so; never look like "nothing filed".
    return streaming ? null : <p role="status" className="text-[13px] text-bone">Could not show this item ({name})</p>;
  };
  return defineComponent({ name, description, props: props as unknown as z.ZodObject, component: Renderer });
}

export const evidenceComponents = [
  evidence("SourceChip", "The filing behind a figure; opens that filing.", ev.sourceChipProps, SourceChip),
  evidence("StatTile", "One figure with its unit, label and source.", ev.statTileProps, StatTile),
  evidence("Ledger", 'Dated money rows with their source. Set onBehalfOf on "on behalf of" rows; they stay out of the total.', ev.ledgerProps, Ledger),
  evidence("Timeline", "Dated events in one order, each with its source.", ev.timelineProps, Timeline),
  evidence("FilingCard", "One filing broken into labelled parts.", ev.filingCardProps, FilingCard),
  evidence("CareerLine", "A person's posts in order, as listed on filings.", ev.careerLineProps, CareerLine),
  evidence("PeerComparison", "One subject against its peers on one named measure.", ev.peerComparisonProps, PeerComparison),
  evidence("MemberCard", "A member of Congress: committees, bills, money received.", ev.memberCardProps, MemberCard),
  evidence("NoRecords", "The source answered and had no records. Draws nothing on the map.", ev.noRecordsProps, NoRecords),
  evidence("CouldNotCheck", "The source did not answer. Offers a Retry. Never use this for no records.", ev.couldNotCheckProps, CouldNotCheck),
];

export const evidenceUiLibrary = createLibrary({ components: evidenceComponents, root: "StatTile" });
