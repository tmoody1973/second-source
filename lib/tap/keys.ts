// A tap's map statements get names made from their content, so a later merge by statement name can never replace a line the first
// answer drew: nodes `tn_<id>`, links `tl_<from>_<to>_<hash of relationship and record>`. The saved map uses the same node keys.
import { createHash } from "node:crypto";
import { nodeKey } from "@/lib/map/tap-context";
import { parseStatement, stringArg } from "@/lib/map/statements";
import type { StreamEvent } from "@/lib/stream/events";

const clean = (s: string): string => s.replace(/[^A-Za-z0-9_]/g, "_");

/** The same event with its statement renamed; anything that is not a MapNode or MapLink statement comes back unchanged. */
export function withContentKey(e: StreamEvent): StreamEvent {
  if (e.type !== "statements" || e.target !== "map") return e;
  const p = parseStatement(e.text);
  if (!p) return e;
  let name: string | null = null;
  if (p.component === "MapNode") {
    const id = stringArg(p.args[0]);
    if (id !== null) name = nodeKey(id);
  } else if (p.component === "MapLink") {
    const [from, to, rel, ref] = [0, 1, 2, 3].map((i) => stringArg(p.args[i]));
    if (from !== null && to !== null && ref !== null) name = `tl_${clean(from)}_${clean(to)}_${createHash("sha1").update(`${rel ?? ""}|${ref}`).digest("hex").slice(0, 8)}`;
  }
  return name === null ? e : { ...e, text: `${name} = ${p.component}(${p.args.join(", ")})\n` };
}
