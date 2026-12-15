"use client";

// The map group of the OpenUI library: React renderers around the one set of props in lib/map/schema.ts.
// Later tasks add the panel, evidence and testing groups to this file.
import { createLibrary, defineComponent, type ComponentRenderProps, type ElementNode } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { MapCanvasView } from "@/components/map/MapCanvas";
import type { LinkView, NodeView } from "@/lib/map/display";
import { LAYOUTS, MapCanvas as CanvasSpec, MapLink as LinkSpec, MapNode as NodeSpec, mapLinkProps, mapNodeProps } from "@/lib/map/schema";
import { useMemo } from "react";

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
