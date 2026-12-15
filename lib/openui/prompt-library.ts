// The libraries the prompts are written from, built on the server: schema-only defineComponent entries (component: null),
// the way lib/map/schema.ts builds mapLibrary. Nothing here imports React or a "use client" module, so promptFor can run in
// a Next server route. library.tsx and panel-library.tsx put renderers on the same definitions (definitions.ts).
import { createLibrary, defineComponent, type DefinedComponent, type Library } from "@openuidev/lang-core";
import { z } from "zod";
import { LAYOUTS, mapLinkProps, modelMapNodeProps } from "@/lib/map/schema";
import * as d from "./definitions";
import { type Person } from "./persons-core";

type Part = DefinedComponent;
const schemaOnly = (x: d.Def): Part => defineComponent({ name: x.name, description: x.description, props: x.props as unknown as z.ZodObject, component: null });
const oneOf = (items: readonly Part[]) => z.union(items.map((c) => c.ref) as unknown as [z.ZodType, z.ZodType]);

const MapNode = defineComponent({ name: "MapNode", description: "One box on the map.", props: modelMapNodeProps, component: null });
const MapLink = defineComponent({ name: "MapLink", description: "One connection between two boxes, backed by one filed record.", props: mapLinkProps, component: null });
const MapCanvas = defineComponent({
  name: "MapCanvas",
  description: "The whole map.",
  props: z.object({ nodes: z.array(MapNode.ref), links: z.array(MapLink.ref), focusNodeId: z.string().optional(), layout: z.enum(LAYOUTS).optional() }),
  component: null,
});
const MAP: readonly Part[] = [MapNode, MapLink, MapCanvas];

const evidence = d.evidenceDefs.map(schemaOnly);
const REPORTER_CHILDREN = [schemaOnly(d.textBlock), ...evidence, ...d.testingDefs.map(schemaOnly), schemaOnly(d.callSheet)];
const BROADCAST_CHILDREN = [schemaOnly(d.textBlock), ...evidence];

type Set = { children: readonly Part[]; panel: Part; stack: Part };
const build = (children: readonly Part[]): Set => {
  const panel = defineComponent({
    name: "Panel",
    description: d.PANEL_DESCRIPTION,
    props: z.object({ title: z.string(), children: z.array(oneOf(children)), tag: z.string().optional() }),
    component: null,
  });
  const stack = defineComponent({ name: "Stack", description: d.STACK_DESCRIPTION, props: z.object({ children: z.array(oneOf([MapCanvas, panel])) }), component: null });
  return { children, panel, stack };
};
const SETS = { reporter: build(REPORTER_CHILDREN), broadcast: build(BROADCAST_CHILDREN) };

const cache = new Map<string, Library>();

/** What the model may write: "full" is the map and the panel (a first answer), "panel" the panel alone, "map" the map alone (a tap). No chrome. */
export function libraryForPrompt(p: Person, scope: "full" | "panel" | "map"): Library {
  const key = `${p === "broadcast" ? "broadcast" : "reporter"}:${scope}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const s = p === "broadcast" ? SETS.broadcast : SETS.reporter;
  const lib =
    scope === "map"
      ? createLibrary({ components: [...MAP], root: "MapCanvas" })
      : scope === "panel"
        ? createLibrary({ components: [s.panel, ...s.children], root: "Panel" })
        : createLibrary({ components: [...MAP, s.stack, s.panel, ...s.children], root: "Stack" });
  cache.set(key, lib);
  return lib;
}
