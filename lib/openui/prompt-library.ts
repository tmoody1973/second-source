// The libraries the prompts are written from, built on the server: schema-only defineComponent entries (component: null),
// the way lib/map/schema.ts builds mapLibrary. Nothing here imports React or a "use client" module, so promptFor can run in
// a Next server route. library.tsx and panel-library.tsx put renderers on the same definitions (definitions.ts).
import { createLibrary, defineComponent, type DefinedComponent, type Library } from "@openuidev/lang-core";
import { z } from "zod";
import { MAP_CANVAS_DESCRIPTION, MAP_LINK_DESCRIPTION, MAP_NODE_DESCRIPTION, mapCanvasProps, mapLinkProps, modelMapNodeProps } from "@/lib/map/schema";
import { BADGE_COMPONENTS } from "@/lib/ask/server-owned";
import * as d from "./definitions";
import { type Person } from "./persons-core";

type Part = DefinedComponent;
const schemaOnly = (x: d.Def): Part => defineComponent({ name: x.name, description: x.description, props: x.props as unknown as z.ZodObject, component: null });

const MapNode = defineComponent({ name: "MapNode", description: MAP_NODE_DESCRIPTION, props: modelMapNodeProps, component: null });
const MapLink = defineComponent({ name: "MapLink", description: MAP_LINK_DESCRIPTION, props: mapLinkProps, component: null });
const MapCanvas = defineComponent({ name: "MapCanvas", description: MAP_CANVAS_DESCRIPTION, props: mapCanvasProps(MapNode, MapLink), component: null });
const MAP: readonly Part[] = [MapNode, MapLink, MapCanvas];

const evidence = d.evidenceDefs.map(schemaOnly);
// Trust badges are the server's (rules review I4): no prompt offers TierChip or VerdictChip; the check set keeps them, so a
// model's badge is dropped by name. The lead card and check steps carry the server's own verdict.
const REPORTER_CHILDREN = [schemaOnly(d.textBlock), ...evidence, ...d.testingDefs.filter((x) => !BADGE_COMPONENTS.has(x.name)).map(schemaOnly), schemaOnly(d.callSheet)];
const REPORTER_BADGES = d.testingDefs.filter((x) => BADGE_COMPONENTS.has(x.name)).map(schemaOnly);
const BROADCAST_CHILDREN = [schemaOnly(d.textBlock), ...evidence];

type Set = { children: readonly Part[]; panel: Part; stack: Part };
const build = (parts: readonly Part[]): Set => {
  const section = defineComponent({ name: "Section", description: d.SECTION_DESCRIPTION, props: d.sectionProps(parts), component: null });
  const children = [...parts, section];
  const panel = defineComponent({
    name: "Panel",
    description: d.PANEL_DESCRIPTION,
    props: d.panelProps(children),
    component: null,
  });
  const stack = defineComponent({ name: "Stack", description: d.STACK_DESCRIPTION, props: d.stackProps([MapCanvas, panel]), component: null });
  return { children, panel, stack };
};
const SETS = { reporter: build(REPORTER_CHILDREN), broadcast: build(BROADCAST_CHILDREN) };
// The same, plus the components only the server writes (the bill card): what a reply that carries the server's own
// statements is checked against, so the server's BillTimeline is never an unknown component.
const SERVER = d.serverOnlyDefs.map(schemaOnly);
const CHECK_SETS = { reporter: build([...REPORTER_CHILDREN, ...REPORTER_BADGES, ...SERVER]), broadcast: build([...BROADCAST_CHILDREN, ...SERVER]) };

const cache = new Map<string, Library>();

/** What the model may write: "full" is the map and the panel (a first answer), "panel" the panel alone, "map" the map alone (a tap). No chrome. */
export function libraryForPrompt(p: Person, scope: "full" | "panel" | "map"): Library {
  return libraryOf(SETS, "prompt", p, scope);
}

/** What a reply is checked against: the prompt's library and the server-only components. */
export function libraryForCheck(p: Person, scope: "full" | "panel" | "map"): Library {
  return libraryOf(CHECK_SETS, "check", p, scope);
}

function libraryOf(sets: typeof SETS, tag: string, p: Person, scope: "full" | "panel" | "map"): Library {
  const key = `${tag}:${p === "broadcast" ? "broadcast" : "reporter"}:${scope}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const s = p === "broadcast" ? sets.broadcast : sets.reporter;
  const lib =
    scope === "map"
      ? createLibrary({ components: [...MAP], root: "MapCanvas" })
      : scope === "panel"
        ? createLibrary({ components: [s.panel, ...s.children], root: "Panel" })
        : createLibrary({ components: [...MAP, s.stack, s.panel, ...s.children], root: "Stack" });
  cache.set(key, lib);
  return lib;
}
