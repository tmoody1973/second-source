// The one place MapNode, MapLink and MapCanvas props are declared. Positional arguments follow this key order.
// Task 12 imports these zod schemas for its defineComponent entries; the parser here uses the same ones.
import { createLibrary, createParser, defineComponent, type Library, type Parser } from "@openuidev/lang-core";
import { z } from "zod";
import { NODE_KINDS, RELATIONSHIPS, TIERS } from "@/lib/domain";

export const NODE_STATES = ["normal", "selected", "dropped"] as const;
export const LAYOUTS = ["free", "path"] as const;

/** What the model may write: every kind but "lead" (leads come from the app's hunts). A test keeps this in step with NODE_KINDS. */
export const MODEL_NODE_KINDS = ["organization", "member", "lobbyist", "lobbying_firm", "committee", "bill"] as const;

export const mapNodeProps = z.object({
  id: z.string().describe("Filed identifier: client:<id>, registrant:<id>, lobbyist:<id>, bill:<type><number>-<congress>, member:<bioguide>, fec_committee:<id>, committee:<id>"),
  kind: z.enum(NODE_KINDS),
  label: z.string(),
  sublabel: z.string().optional(),
  tier: z.enum(TIERS),
  state: z.enum(NODE_STATES).optional(),
});

/** The MapNode props the prompts show: the same, with no "lead" kind. The renderer keeps "lead" for nodes the hunts inject. */
export const modelMapNodeProps = mapNodeProps.extend({ kind: z.enum(MODEL_NODE_KINDS) });

export const mapLinkProps = z.object({
  from: z.string(),
  to: z.string(),
  relationship: z.enum(RELATIONSHIPS),
  recordRef: z.string().describe("lda:<filing uuid>, fec:<id>, congress:<id> or senate:<id> of the record that shows the link"),
  tier: z.enum(TIERS).describe("Set by the server from the record check; the model's value is ignored"),
  amountUsd: z.number().optional(),
  amountLabel: z.string().optional(),
  date: z.string().optional(),
});

// The renderer is the framework adapter's business (Task 12); lang-core stores this value and never calls it.
const NO_RENDERER = null;

export const MapNode = defineComponent({ name: "MapNode", description: "One box on the map.", props: mapNodeProps, component: NO_RENDERER });
export const MapLink = defineComponent({ name: "MapLink", description: "One connection between two boxes, backed by one filed record.", props: mapLinkProps, component: NO_RENDERER });
export const MapCanvas = defineComponent({
  name: "MapCanvas",
  description: "The whole map.",
  props: z.object({
    nodes: z.array(MapNode.ref),
    links: z.array(MapLink.ref),
    focusNodeId: z.string().optional(),
    layout: z.enum(LAYOUTS).optional(),
  }),
  component: NO_RENDERER,
});

export const mapLibrary: Library = createLibrary({ components: [MapNode, MapLink, MapCanvas], root: "MapCanvas" });

/** A parser for programs made of map statements only. */
export const createMapParser = (): Parser => createParser(mapLibrary.toJSONSchema(), "MapCanvas");
