import { parseExpression, split, tokenize, walkAST, type ASTNode } from "@openuidev/lang-core";
import { STATEMENT_START } from "./statement-start";

// Cutting a streamed OpenUI Lang reply into complete statements, and sorting them into map and panel.
// lang-core is the only lexer here: where a statement ends, what is a string or a comment, and what each
// argument is all come from its tokenize / split / parseExpression. Two lexers that disagree let text hide.

export type ParsedStatement = {
  name: string;
  component: string;
  /** Top-level arguments as lang-core read them, written back canonically (strings JSON-quoted). */
  args: readonly string[];
  text: string;
};

const MAP_COMPONENTS = new Set(["MapNode", "MapLink", "MapCanvas"]);

// lang-core token kinds; its `T` enum is a const enum and cannot be imported. Newline, end of input,
// a capitalised name (`MapLink`), and an `@name` call.
const NEWLINE = 0;
const EOF = 13;
const TYPE = 17;
const AT_NAME = 35;

type Token = ReturnType<typeof tokenize>[number];
const kind = (t: Token): number => t.t as number;
const isReal = (t: Token): boolean => kind(t) !== NEWLINE && kind(t) !== EOF;

/** Whether this text holds any token for lang-core (comments and whitespace do not). */
export const hasTokens = (text: string): boolean => tokenize(text).some(isReal);

/**
 * Every map component lang-core finds in this text, one entry per occurrence (an array, so two count as two):
 * by name token and by its expression parser, whichever finds more. Strings and comments never count.
 */
export function mapComponentsIn(text: string): readonly string[] {
  try {
    const tokens = tokenize(text);
    const named = tokens.flatMap((t) =>
      (kind(t) === TYPE || kind(t) === AT_NAME) && typeof t.v === "string" && MAP_COMPONENTS.has(t.v) ? [t.v] : [],
    );
    const parsed: string[] = [];
    for (const st of split(tokens)) {
      walkAST(parseExpression(st.tokens), (n) => {
        if (n.k === "Comp" && MAP_COMPONENTS.has(n.name)) parsed.push(n.name);
      });
    }
    return named.length >= parsed.length ? named : parsed;
  } catch {
    // Fail closed: if lang-core cannot read it, any mention of a map component counts as one.
    return [...text.matchAll(/Map(?:Node|Link|Canvas)/g)].map((m) => m[0]);
  }
}

/** Plain values written back the way lang-core reads them; anything else (operators, state, objects) is null. */
function canonical(n: ASTNode): string | null {
  switch (n.k) {
    case "Str":
      return JSON.stringify(n.v);
    case "Num":
      return Number.isFinite(n.v) ? String(n.v) : null;
    case "Bool":
      return String(n.v);
    case "Null":
      return "null";
    case "Ref":
      return n.n;
    case "Arr": {
      const els = n.els.map(canonical);
      return els.every((e) => e !== null) ? `[${els.join(", ")}]` : null;
    }
    case "Comp": {
      if (n.fn || n.mappedProps) return null;
      const args = n.args.map(canonical);
      return args.every((a) => a !== null) ? `${n.name}(${args.join(", ")})` : null;
    }
    default:
      return null;
  }
}

// The canonical head `name = Component(`, nothing but spaces or tabs before the paren. It reads no strings:
// it only refuses spellings lang-core accepts but we will not (a NUL, a zero-width space, "$" ...).
const HEAD = /^\s*([A-Za-z_$][\w$]*)\s*=\s*([A-Za-z_]\w*)[ \t]*\(/;

/**
 * `name = Component(args)` as lang-core reads it, or null: not exactly one statement, a root that is not a
 * plain component call, a non-canonical head, or an argument that is not a plain value.
 */
export function parseStatement(text: string): ParsedStatement | null {
  const head = HEAD.exec(text);
  if (!head) return null;
  try {
    const stmts = split(tokenize(text));
    const st = stmts[0];
    if (stmts.length !== 1 || st === undefined || st.id !== head[1]) return null;
    const root = parseExpression(st.tokens);
    if (root.k !== "Comp" || root.name !== head[2] || root.fn || root.mappedProps) return null;
    const args = root.args.map(canonical);
    if (!args.every((a): a is string => a !== null)) return null;
    return { name: st.id, component: root.name, args, text };
  } catch {
    return null;
  }
}

/** The name lang-core gives the first statement in this text, or "". */
export const statementName = (text: string): string => split(tokenize(text))[0]?.id ?? "";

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
 * Statements lang-core has closed with a newline, in order, plus the lines it skipped (not statements) as their
 * own entries. A statement still open (inside a string, a list or a call, or with no newline yet) stays in `rest`.
 */
export function completeStatements(buffer: string): { complete: readonly string[]; rest: string } {
  const tokens = tokenize(buffer);
  const complete: string[] = [];
  const give = (text: string) => {
    if (text.trim() !== "") complete.push(text.trim());
  };
  let cut = 0;
  for (const st of split(tokens)) {
    const start = st.start ?? cut;
    const end = st.end ?? buffer.length;
    // The newline before a statement's first token is the one lang-core split on (nothing else on that line
    // before it can hold a newline), so the statement keeps its whole line.
    const lineStart = Math.max(cut, buffer.lastIndexOf("\n", start - 1) + 1);
    give(buffer.slice(cut, lineStart));
    if (end >= buffer.length) return { complete, rest: buffer.slice(lineStart) };
    give(buffer.slice(lineStart, end));
    cut = end + 1;
  }
  const lastNewline = tokens.filter((t) => kind(t) === NEWLINE && (t.start ?? -1) >= cut).at(-1)?.start;
  if (lastNewline === undefined) return { complete, rest: buffer.slice(cut) };
  give(buffer.slice(cut, lastNewline));
  return { complete, rest: buffer.slice(lastNewline + 1) };
}

/**
 * One isolated piece (lib/map/prose.ts) as lang-core reads it on its own: its complete entries, or null when it does not close as
 * at most one statement (a string or bracket left open, or lang-core reads two statements where we cut one).
 */
export function readIsolated(text: string): readonly string[] | null {
  const { complete, rest } = completeStatements(`${text}\n`);
  return rest.trim() === "" && complete.filter(hasTokens).length <= 1 ? complete : null;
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
  const name = STATEMENT_START.exec(statement)?.[1];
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
