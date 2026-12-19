// Streaming wave, item 2: the selector for the piece one "Show the code" line drew, so hovering or focusing the line can light
// it on screen. Panel pieces carry their statement name (the Panel and Section wrappers, lib/openui/panel-library.tsx); map
// boxes carry their node id (components/map/MapNodeView.tsx). A line on the map lights the two boxes it joins.
import type { CodeLine } from "./investigation";

const HEAD = /^\s*([A-Za-z_]\w*)\s*=\s*([A-Za-z_]\w*)\(/m;
const STRING = /"((?:[^"\\]|\\.)*)"/g;
// Inside a quoted attribute value only a quote or a backslash needs escaping.
const attr = (name: string, value: string) => `[${name}="${value.replace(/["\\]/g, (c) => `\\${c}`)}"]`;

function strings(call: string): string[] {
  const out: string[] = [];
  for (const m of call.matchAll(STRING)) {
    try {
      out.push(JSON.parse(`"${m[1]}"`) as string);
    } catch {
      return out;
    }
  }
  return out;
}

/** A CSS selector for what the line's first statement drew; null when the line is not a statement. */
export function codeTarget(line: CodeLine): string | null {
  const m = HEAD.exec(line.text);
  if (!m) return null;
  const [, name, component] = m as unknown as [string, string, string];
  if (line.target === "panel") return component === "Panel" ? '[data-testid="panel-scroll"]' : attr("data-openui-source", name);
  if (component === "MapCanvas") return 'section[aria-label="Map"]';
  const call = line.text.slice((m.index ?? 0) + m[0].length).split("\n")[0] ?? "";
  const [a, b] = strings(call);
  if (component === "MapNode" && a !== undefined) return attr("data-node-id", a);
  if (component === "MapLink" && a !== undefined && b !== undefined) return `${attr("data-node-id", a)}, ${attr("data-node-id", b)}`;
  return null;
}
