// Adds finished map statements to the map without ever taking one away (decision 001).
import { mergeStatements } from "@openuidev/lang-core";
import { parseStatement, stringArg, type ParsedStatement } from "./statements";

export type MapProgram = string;

const ROOT = "root";

const entries = (program: string): ParsedStatement[] =>
  program.split("\n").flatMap((l) => {
    const p = parseStatement(l);
    return p && (p.component === "MapNode" || p.component === "MapLink") ? [p] : [];
  });

const nodeIdOf = (p: ParsedStatement) => stringArg(p.args[0]);
const linkKey = (p: ParsedStatement) => [0, 1, 3].map((i) => stringArg(p.args[i]) ?? "").join("|");

const canvas = (all: readonly ParsedStatement[]): string => {
  const names = (c: string) => all.filter((p) => p.component === c).map((p) => p.name).join(", ");
  return `${ROOT} = MapCanvas([${names("MapNode")}], [${names("MapLink")}])`;
};

/**
 * Merges map statements into `prev`. A node already on the map (same id) or a link already on it
 * (same from, to and record) is left as it is; a link whose end is not on the map is held back;
 * the MapCanvas root is rebuilt to list everything. Incoming MapCanvas statements are ignored.
 */
export function mergeMap(prev: MapProgram, incoming: readonly string[]): MapProgram {
  const existing = entries(prev);
  const taken = new Set(existing.map((p) => p.name));
  const nodeIds = new Set(existing.flatMap((p) => (p.component === "MapNode" ? [nodeIdOf(p) ?? ""] : [])));
  const linkKeys = new Set(existing.flatMap((p) => (p.component === "MapLink" ? [linkKey(p)] : [])));
  const added: ParsedStatement[] = [];
  const fresh = (name: string): string => {
    let n = name;
    for (let i = 2; taken.has(n); i++) n = `${name}_${i}`;
    taken.add(n);
    return n;
  };
  const parsed = incoming.flatMap((s) => parseStatement(s) ?? []);
  for (const p of parsed.filter((x) => x.component === "MapNode")) {
    const id = nodeIdOf(p);
    if (id === null || nodeIds.has(id)) continue;
    nodeIds.add(id);
    added.push({ ...p, name: fresh(p.name) });
  }
  for (const p of parsed.filter((x) => x.component === "MapLink")) {
    const [from, to] = [stringArg(p.args[0]), stringArg(p.args[1])];
    if (from === null || to === null || !nodeIds.has(from) || !nodeIds.has(to) || linkKeys.has(linkKey(p))) continue;
    linkKeys.add(linkKey(p));
    added.push({ ...p, name: fresh(p.name) });
  }
  const all = [...existing, ...added];
  if (all.length === existing.length && prev !== "") return prev;
  const patch = [canvas(all), ...added.map((p) => `${p.name} = ${p.component}(${p.args.join(", ")})`)].join("\n");
  return mergeStatements(prev, patch, ROOT);
}
