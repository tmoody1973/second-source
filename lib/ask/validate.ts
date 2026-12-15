// What lang-core says about a reply (ruling 3 and 4): errors that trigger one repair, and the panel statements whose props fail
// their schema, so each is reported as dropped with its component's name instead of vanishing.
import { createParser, type ValidationError } from "@openuidev/lang-core";
import { libraryForPrompt } from "@/lib/openui/prompt-library";
import type { Person } from "@/lib/openui/persons-core";
import type { StreamEvent } from "@/lib/stream/events";
import type { AskKind } from "./message";

const MAP_COMPONENTS = new Set(["MapNode", "MapLink", "MapCanvas"]);
const real = (errors: readonly ValidationError[]): ValidationError[] => errors.filter((e) => e.severity !== "warning");

/** Parse and validation errors in a whole reply, read against the library this kind and person was given. */
export function replyErrors(kind: AskKind, person: Person, text: string): readonly ValidationError[] {
  const lib = libraryForPrompt(person, kind === "first_answer" ? "full" : "panel");
  try {
    return real(createParser(lib.toJSONSchema(), kind === "first_answer" ? "Stack" : "Panel").parse(text).meta.errors);
  } catch {
    return [{ code: "parse-exception" as ValidationError["code"], component: "", path: "", message: "The reply could not be parsed" }];
  }
}

const PANEL_HEAD = /^\s*[A-Za-z_$][\w$]*(\s*=\s*Panel\s*\()/;

/** Errors in the panel statements as the browser got them: the Panel statement becomes the root, the rest keep their names. */
export function panelErrors(person: Person, panelStatements: readonly string[]): readonly ValidationError[] {
  if (!panelStatements.some((s) => PANEL_HEAD.test(s))) return [];
  const program = panelStatements.map((s) => s.replace(PANEL_HEAD, "root$1")).join("\n");
  return replyErrors("panel", person, program);
}

/** One dropped-statement event per statement that failed, named by its component. Map statements are the stream check's to report. */
export function droppedForErrors(errors: readonly ValidationError[], already: ReadonlySet<string>): StreamEvent[] {
  const out = new Map<string, StreamEvent>();
  for (const e of errors) {
    if (MAP_COMPONENTS.has(e.component)) continue;
    const name = e.statementId ?? "root";
    if (already.has(name) || out.has(name)) continue;
    out.set(name, e.statementId === undefined
      ? { type: "statement_dropped", name, reason: "reply_not_readable" }
      : { type: "statement_dropped", name, reason: "invalid_props", component: e.component });
  }
  return [...out.values()];
}

/** Does any error sit in something other than the map? Map statements are checkStream's to judge, so they alone never justify a repair. */
export const touchesPanel = (errors: readonly ValidationError[]): boolean => errors.some((e) => !MAP_COMPONENTS.has(e.component));
