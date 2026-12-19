import { STATEMENT_START } from "./statement-start";
// Statement isolation: runs on whole lines BEFORE lang-core sees anything, and cuts the reply into pieces that lang-core then reads
// one at a time, so a stray apostrophe or bracket can only break the statement it is in, never the ones after it.
//
// - A statement starts at a head line (`name =`, lib/map/statement-start.ts) whose right-hand side begins as an expression
//   (see startsExpression). A head whose right-hand side is words ("Result = the firm lobbied ...") is prose.
// - Its piece takes every following line while its own string or brackets are open, plus comment and blank lines, plus a
//   `?`/`:` line that balances on its own (a continuation, as lang-core reads one).
// - A head line closes the piece before it, even one whose string or brackets are still open: the prompt puts each statement on
//   its own line, so a statement still open at the next head is broken, and it is read (and dropped) on its own. The one exception
//   is an indented head-shaped line inside an open string, which is that string's text.
// - Any other line is the model talking: prose, dropped. It also closes the piece before it.
// Line-based, so chunk size never changes a piece.
const CONTINUATION = /^\s*[?:]/;
const COMMENT = /^\s*\/\//;

type State = { quote: string | null; depth: number };
const OPEN = (s: State): boolean => s.quote !== null || s.depth > 0;

/** Where a line leaves the string/bracket state of the statement it belongs to. A `//` outside a string ends the line's code. */
function scan(line: string, from: State): State {
  let { quote, depth } = from;
  for (let i = 0; i < line.length; i++) {
    const c = line[i] as string;
    if (quote !== null) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "/" && line[i + 1] === "/") break;
    else if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth = Math.max(0, depth - 1);
  }
  return { quote, depth };
}

// What a right-hand side may begin with. A call is `Upper(`, allowing what lang-core allows between the name and the paren (a
// space, a control character, ...): calls, strings, lists, objects and parentheses are lang-core's to judge. A plain value (number, `$ref`, reference, true/false/null) must end the code or be followed
// by an operator: "the firm", "Hasbro's", "$1.2M" and "14 filings" are prose.
const OPENER = /^(?:[A-Z][\w$]*[^\w\n"'(]*\(|@[A-Za-z_][\w$]*\(|["'[{(])/;
const ATOM = /^(?:-?\d+(?:\.\d+)?|\$?[A-Za-z_][\w$]*(?:\.[A-Za-z_][\w$]*)*)/;
const AFTER_ATOM = /^(?:$|\/\/|\?|&&|\|\||[=!]=|[<>]=?|[+\-*/%[.])/;

export function startsExpression(rhs: string): boolean {
  const r = rhs.trimStart();
  if (OPENER.test(r)) return true;
  const atom = ATOM.exec(r);
  return atom !== null && AFTER_ATOM.test(r.slice(atom[0].length).trim());
}

/** A statement (head line and what belongs to it), loose comment/blank lines outside any statement, or one prose line. */
export type Piece = { kind: "statement"; name: string; text: string } | { kind: "loose"; text: string } | { kind: "prose" };

export type Segmenter = {
  /** Feed a chunk; get the pieces it finished, in order. */
  push(chunk: string): Piece[];
  /** The end of the stream: the held line is judged and the open piece is closed. */
  end(): Piece[];
};

export function createSegmenter(): Segmenter {
  let held = ""; // the incomplete last line, until its newline or the end
  let cur: { name: string; text: string; state: State } | null = null;
  let loose = "";

  const close = (out: Piece[]): void => {
    if (loose !== "") out.push({ kind: "loose", text: loose });
    loose = "";
    if (cur) out.push({ kind: "statement", name: cur.name, text: cur.text });
    cur = null;
  };

  const judge = (line: string, nl: string, out: Piece[]): void => {
    const head = STATEMENT_START.exec(line);
    const inString = cur !== null && cur.state.quote !== null;
    if (head && !(inString && /^\s/.test(line))) {
      close(out);
      if (!startsExpression(line.slice(head[0].length))) {
        out.push({ kind: "prose" });
        return;
      }
      cur = { name: head[1] as string, text: line + nl, state: scan(line, { quote: null, depth: 0 }) };
      return;
    }
    if (cur && OPEN(cur.state)) {
      cur = { ...cur, text: cur.text + line + nl, state: scan(line, cur.state) };
      return;
    }
    if (line.trim() === "" || COMMENT.test(line)) {
      if (cur) cur = { ...cur, text: cur.text + line + nl };
      else loose += line + nl;
      return;
    }
    // A `?`/`:` line continues the statement before it only if it is balanced on its own; "? What's next" or ": here's (open" is prose.
    if (cur && CONTINUATION.test(line) && !OPEN(scan(line, { quote: null, depth: 0 }))) {
      cur = { ...cur, text: cur.text + line + nl };
      return;
    }
    close(out);
    out.push({ kind: "prose" });
  };

  return {
    push(chunk) {
      const lines = `${held}${chunk}`.split("\n");
      held = lines.pop() ?? "";
      const out: Piece[] = [];
      for (const line of lines) judge(line, "\n", out);
      return out;
    },
    end() {
      const out: Piece[] = [];
      if (held !== "") judge(held, "", out);
      held = "";
      close(out);
      return out;
    },
  };
}

/** The pieces of a whole reply. */
export function segments(text: string): readonly Piece[] {
  const s = createSegmenter();
  return [...s.push(text), ...s.end()];
}

/** The same cut over a whole reply, without the prose: what lang-core (and Autofix) should be given. */
export const stripProse = (text: string): string => segments(text).map((p) => (p.kind === "prose" ? "" : p.text)).join("");
