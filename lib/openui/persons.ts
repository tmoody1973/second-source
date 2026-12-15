// One OpenUI library per person (R1). Phase 1 builds the reporter (map, evidence, testing, CallSheet) and the broadcast
// (map and evidence, large variant, nothing to type into or edit). The other three return the reporter library.
import { createLibrary, type DefinedComponent, type Library } from "@openuidev/react-lang";
import { large } from "@/components/evidence/Large";
import { evidenceComponents, MapCanvas, MapLink, MapNode, mapUiLibrary, testingComponents } from "./library";
import { CallSheetSpec, panelSpec, PersonSwitchSpec, stackSpec, TextBlockSpec } from "./panel-library";
import type { Person } from "./persons-core";

export { isBuilt, PERSONS, PERSON_LABELS, type Person } from "./persons-core";
export { PersonSwitchSpec };

// The map, evidence and testing entries are typed by their own props; the library only needs them as a list.
const defs = (xs: readonly unknown[]): DefinedComponent[] => xs as DefinedComponent[];
const MAP = defs([MapNode, MapLink, MapCanvas]);

type Set = { children: readonly DefinedComponent[]; panel: DefinedComponent; stack: DefinedComponent; chrome: readonly DefinedComponent[] };

function build(children: readonly DefinedComponent[], chrome: readonly DefinedComponent[], size: "normal" | "large" = "normal"): Set {
  const panel = defs([panelSpec(children, size)])[0] as DefinedComponent;
  return { children, panel, stack: defs([stackSpec([MapCanvas, panel])])[0] as DefinedComponent, chrome };
}

const evidence = defs(evidenceComponents);
const REPORTER = build(defs([TextBlockSpec, ...evidence, ...testingComponents, CallSheetSpec]), defs([PersonSwitchSpec]));
const BROADCAST = build(defs([large(defs([TextBlockSpec])[0] as DefinedComponent), ...evidence.map(large)]), [], "large");

const setFor = (p: Person): Set => (p === "broadcast" ? BROADCAST : REPORTER);

const libs = new Map<Set, Library>();

/** Every component the person's screens can draw, including the chrome that sets $person. */
export function libraryFor(p: Person): Library {
  const s = setFor(p);
  const hit = libs.get(s);
  if (hit) return hit;
  const lib = createLibrary({ components: [...MAP, s.stack, s.panel, ...s.children, ...s.chrome], root: "Stack" });
  libs.set(s, lib);
  return lib;
}

const promptLibs = new Map<string, Library>();

/** What the model may write: "full" is the map and the panel (a first answer), "panel" the panel alone, "map" the map alone (a tap). No chrome. */
export function libraryForPrompt(p: Person, scope: "full" | "panel" | "map"): Library {
  if (scope === "map") return mapUiLibrary;
  const s = setFor(p);
  const key = `${p === "broadcast" ? "broadcast" : "reporter"}:${scope}`;
  const hit = promptLibs.get(key);
  if (hit) return hit;
  const lib =
    scope === "panel"
      ? createLibrary({ components: [s.panel, ...s.children], root: "Panel" })
      : createLibrary({ components: [...MAP, s.stack, s.panel, ...s.children], root: "Stack" });
  promptLibs.set(key, lib);
  return lib;
}
