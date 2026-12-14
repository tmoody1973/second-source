import { parseExpression, split, tokenize, walkAST } from "@openuidev/lang-core";

// Cutting a streamed OpenUI Lang reply into complete statements, and sorting them into map and panel.

export type ParsedStatement = {
  name: string;
  component: string;
  /** Top-level arguments exactly as written (strings keep their quotes). */
  args: readonly string[];
  text: string;
};

const MAP_COMPONENTS = new Set(["MapNode", "MapLink", "MapCanvas"]);

/**
 * The map components lang-core's own tokenizer and expression parser find anywhere in this statement
 * (inline and nested ones included). lang-core, not a regex, is the authority on what is a map element.
 */
export function mapComponentsIn(statement: string): ReadonlySet<string> {
  const found = new Set<string>();
  try {
    for (const stmt of split(tokenize(statement))) {
      walkAST(parseExpression(stmt.tokens), (n) => {
        if (n.k === "Comp" && MAP_COMPONENTS.has(n.name)) found.add(n.name);
      });
    }
  } catch {
    // Fail closed: if lang-core cannot read it, any mention of a map component counts as one.
    for (const m of statement.matchAll(/Map(?:Node|Link|Canvas)/g)) found.add(m[0]);
  }
  return found;
}

type Scan = { depth: number; inString: boolean };

function scan(text: string, onTopComma?: (i: number) => void): Scan {
  let depth = 0;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    else if (c === "," && depth === 0) onTopComma?.(i);
  }
  return { depth, inString };
}

/** Argument tokens at the top level of `inner`; commas inside strings, brackets and calls do not split. */
export function splitArgs(inner: string): string[] {
  const cuts: number[] = [];
  scan(inner, (i) => cuts.push(i));
  const parts: string[] = [];
  let from = 0;
  for (const c of [...cuts, inner.length]) {
    parts.push(inner.slice(from, c).trim());
    from = c + 1;
  }
  return parts.length === 1 && parts[0] === "" ? [] : parts;
}

// Canonical form only: lang-core also reads a call with other characters between the name and "(" (a NUL, a
// zero-width space, "$" ...), which this regex does not. That is why mapComponentsIn, not this regex, decides
// what counts as a map statement; a map statement this regex cannot read is dropped by checkStream.
const CALL = /^\s*([A-Za-z_$][\w$]*)\s*=\s*([A-Za-z_]\w*)[ \t]*\(([\s\S]*)\)\s*$/;

/** `name = Component(args)` split into its parts, or null for anything else (a list, a `$state`, a stray line). */
export function parseStatement(text: string): ParsedStatement | null {
  const m = CALL.exec(text);
  if (!m) return null;
  return { name: m[1] as string, component: m[2] as string, args: splitArgs(m[3] as string), text };
}

/** The value of a string token such as `"abc"`, or null when the token is not a string. */
export function stringArg(token: string | undefined): string | null {
  if (token === undefined || !token.startsWith('"')) return null;
  try {
    const v: unknown = JSON.parse(token);
    return typeof v === "string" ? v : null;
  } catch {
    return null;
  }
}

/**
 * Statements whose line has ended and whose strings and brackets are closed. A statement still open
 * (cut inside a string, a list or a call, or with no newline yet) stays in `rest` for the next chunk.
 */
export function completeStatements(buffer: string): { complete: readonly string[]; rest: string } {
  const complete: string[] = [];
  let start = 0;
  let from = 0;
  for (;;) {
    const nl = buffer.indexOf("\n", from);
    if (nl === -1) break;
    const candidate = buffer.slice(start, nl);
    const s = scan(candidate);
    if (s.depth <= 0 && !s.inString) {
      if (candidate.trim() !== "") complete.push(candidate.trim());
      start = nl + 1;
    }
    from = nl + 1;
  }
  return { complete, rest: buffer.slice(start) };
}

const identifiers = (args: readonly string[]): string[] =>
  args.flatMap((a) => a.replace(/"(?:[^"\\]|\\.)*"/g, "").match(/[A-Za-z_$][\w$]*/g) ?? []);

/** Names a MapCanvas statement points at: node and link lists, written inline or as variables. */
export const canvasRefs = (statements: readonly string[]): ReadonlySet<string> =>
  new Set(statements.flatMap((s) => (parseStatement(s)?.component === "MapCanvas" ? identifiers(parseStatement(s)?.args ?? []) : [])));

export type Route = "map" | "panel" | "skip";

/**
 * Where one statement goes. Map components and the lists a MapCanvas points at are the map's (the app
 * rebuilds the canvas itself); the Stack root goes nowhere; every other statement belongs to the panel.
 */
export function routeOf(statement: string, refs: ReadonlySet<string>): Route {
  const p = parseStatement(statement);
  if (p && MAP_COMPONENTS.has(p.component)) return "map";
  const name = /^\s*([A-Za-z_$][\w$]*)\s*=/.exec(statement)?.[1];
  if (name !== undefined && refs.has(name)) return "skip";
  if (p?.component === "Stack") return "skip";
  return "panel";
}

/** Map statements (node, link, canvas) versus panel statements. ponytail: by component, not by walking the roots. */
export function splitByRoot(statements: readonly string[]): { map: readonly string[]; panel: readonly string[] } {
  const refs = canvasRefs(statements);
  const routes = statements.map((s) => routeOf(s, refs));
  return {
    map: statements.filter((_, i) => routes[i] === "map"),
    panel: statements.filter((_, i) => routes[i] === "panel"),
  };
}
