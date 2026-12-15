import { STATEMENT_START } from "./statement-start";
// Prose filter: runs on whole lines BEFORE lang-core sees anything, because a stray apostrophe or bracket in "I'll search first."
// would open a string or group that swallows the rest of the reply. A line at depth 0, outside any statement, that is neither a
// statement start (`name =`, lib/map/statement-start.ts) nor a comment nor a continuation (`? :`) is the model talking: dropped. Depth is tracked only
// from statement heads on, so a statement's own multi-line strings and brackets pass untouched. Line-based, so chunk size never matters.
const CONTINUATION = /^\s*[?:]/;
const COMMENT = /^\s*\/\//;

type State = { quote: string | null; depth: number };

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

export type ProseFilter = {
  /** Feed a chunk; get the text that may go on (whole lines only) and how many prose lines were dropped. */
  push(chunk: string): { text: string; dropped: number };
  /** The end of the stream: the held last line is judged like any other. */
  end(): { text: string; dropped: number };
};

export function createProseFilter(): ProseFilter {
  let held = ""; // the incomplete last line, until its newline or the end
  let state: State = { quote: null, depth: 0 };
  let open = false; // a statement is still open: its brackets or string are unclosed
  let after = false; // the last line that counted was a statement or its continuation, so a `?`/`:` line may continue it

  const judge = (line: string): boolean => {
    if (!(open && state.quote !== null) && STATEMENT_START.test(line)) {
      state = scan(line, { quote: null, depth: 0 });
      open = state.quote !== null || state.depth > 0;
      after = true;
      return true;
    }
    if (open) {
      state = scan(line, state);
      open = state.quote !== null || state.depth > 0;
      return true;
    }
    if (line.trim() === "" || COMMENT.test(line)) return true;
    // A `?`/`:` line continues the statement before it only if it is balanced on its own; "? What's next" or ": here's (open" is prose.
    const end = scan(line, { quote: null, depth: 0 });
    if (CONTINUATION.test(line) && after && end.quote === null && end.depth === 0) return true;
    after = false;
    return false;
  };

  const run = (lines: string[], last: boolean): { text: string; dropped: number } => {
    let text = "";
    let dropped = 0;
    lines.forEach((line, i) => {
      const nl = last && i === lines.length - 1 ? "" : "\n";
      if (judge(line)) text += line + nl;
      else dropped++;
    });
    return { text, dropped };
  };

  return {
    push(chunk) {
      const lines = `${held}${chunk}`.split("\n");
      held = lines.pop() ?? "";
      return run(lines, false);
    },
    end() {
      const rest = held;
      held = "";
      return rest === "" ? { text: "", dropped: 0 } : run([rest], true);
    },
  };
}

/** The same filter over a whole reply: what is left is what lang-core should be asked about. */
export function stripProse(text: string): string {
  const f = createProseFilter();
  const a = f.push(text);
  return a.text + f.end().text;
}
