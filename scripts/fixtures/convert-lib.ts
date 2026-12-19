// Converts Phase 0 model replies (nicknames and bare filing uuids) into the Phase 1 map syntax (decision 019).
// Deterministic and offline. Every node must trace to an identifier a filing carries; otherwise it throws,
// listing every node it could not place (no guessing, rule 3).
import { nodeId, parseNodeId, type NodeIdPrefix, type Relationship } from "../../lib/domain";
import { parseStatement, stringArg } from "../../lib/map/statements";
import type { LdaFiling } from "../../lib/sources/lda";
import { convertPanel } from "./convert-panel";

export const DROP_REASON = "rule 6: leads come only from the hunts, with their checks";

export type Dropped = { statement: string; line: string; reason: string };
export type Converted = { text: string; dropped: readonly Dropped[]; ids: ReadonlyMap<string, string>; droppedNames: ReadonlySet<string> };
/** What a tap inherits from the reply it continues: typed ids, and statement names that reply dropped. */
export type Context = { ids: ReadonlyMap<string, string>; droppedNames: ReadonlySet<string> };
const NO_CONTEXT: Context = { ids: new Map(), droppedNames: new Set() };

type Lobbyists = { lobbyist?: { id: number; first_name?: string; last_name?: string } }[];
const lobbyistsOf = (f: LdaFiling): { id: number; first: string; last: string }[] =>
  (f.lobbying_activities ?? []).flatMap((a) =>
    ((a as { lobbyists?: Lobbyists }).lobbyists ?? []).flatMap((l) =>
      l.lobbyist ? [{ id: l.lobbyist.id, first: l.lobbyist.first_name ?? "", last: l.lobbyist.last_name ?? "" }] : [],
    ),
  );

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toUpperCase();

type NodeDef = { local: string; kind: string; label: string; recordId: string | null; statement: string };
type LinkDef = { statement: string; from: string; to: string; recordId: string; solid: boolean; label: string };

const only = <T>(xs: readonly T[]): T | null => (new Set(xs).size === 1 ? (xs[0] as T) : null);

export type Conversion = { name: string; context?: string };

/** Outputs a test and the committed files share: which replies are converted, and which reply gives a tap its context. */
export const CONVERSIONS: readonly Conversion[] = [
  { name: "anthropic_claude-sonnet-5.5_effort-low_r1_1-reporter.txt" },
  { name: "anthropic_claude-sonnet-5.5_effort-low_r1_5-no-records.txt" },
  { name: "anthropic_claude-sonnet-5.5_effort-low_r1_3-deeper.txt", context: "anthropic_claude-sonnet-5.5_effort-low_r1_1-reporter.txt" },
  { name: "google_gemini-3.8-flash_effort-low_r1_3-deeper.txt" },
  { name: "anthropic_claude-sonnet-5.5_effort-low_tap-nodesOnly_r1.txt", context: "anthropic_claude-sonnet-5.5_effort-low_r1_1-reporter.txt" },
  { name: "google_gemini-3.8-flash_effort-low_tap-nodesOnly_r1.txt" },
];

function relationshipFor(from: string, to: string): Relationship | null {
  const a = parseNodeId(from)?.kind;
  const b = parseNodeId(to)?.kind;
  if (!a || !b) return null;
  const party = (k: NodeIdPrefix) => k === "client" || k === "registrant";
  if (party(a) && party(b) && a !== b) return "hired";
  if (party(a) && b === "bill") return "lobbied_on";
  if ((party(a) && b === "lobbyist") || (a === "lobbyist" && party(b))) return "lists_lobbyist";
  return null;
}

export function convertReply(text: string, cache: readonly LdaFiling[], context: Context = NO_CONTEXT): Converted {
  const filings = new Map(cache.map((f) => [f.filing_uuid, f]));
  const lines = text.split("\n");
  const nodes = new Map<string, NodeDef>();
  const links: LinkDef[] = [];
  for (const line of lines) {
    const p = parseStatement(line);
    if (p?.component === "MapNode") {
      const [id, kind, label, rec] = p.args.map(stringArg);
      if (id && kind && label !== null) nodes.set(id, { local: id, kind, label, recordId: rec ?? null, statement: p.name });
    } else if (p?.component === "MapLink") {
      const [from, to, rec] = p.args.map(stringArg);
      const label = p.args[4] !== undefined ? (stringArg(p.args[4]) ?? "") : "";
      if (from && to && rec) links.push({ statement: p.name, from, to, recordId: rec, solid: p.args[3] === "true", label });
    }
  }

  const problems: string[] = [];
  const leads = new Set([...nodes.values()].filter((n) => n.kind === "lead").map((n) => n.local));
  const kept = links.filter((l) => !leads.has(l.from) && !leads.has(l.to));
  const filing = (uuid: string, why: string): LdaFiling | null => {
    const f = filings.get(uuid);
    if (!f) problems.push(`${why}: filing ${uuid} is not in the record cache`);
    return f ?? null;
  };
  const citedBy = (local: string, own: string | null): LdaFiling[] =>
    [...new Set([...(own ? [own] : []), ...kept.filter((l) => l.from === local || l.to === local).map((l) => l.recordId)])]
      .flatMap((u) => filing(u, local) ?? []);

  const ids = new Map<string, string>();
  const typed = (local: string, def: NodeDef | undefined): string | null => {
    const known = context.ids.get(local);
    if (!def && known) return known;
    const own = def?.recordId ?? null;
    const cited = citedBy(local, null);
    const fs = own ? [filing(own, local)].flatMap((f) => f ?? []) : cited;
    if (fs.length === 0) return null;
    const kind = def?.kind ?? "lobbying_firm"; // an undefined tap node is the tapped registrant (rule 8)
    if (kind === "organization") {
      const id = only(fs.map((f) => f.client?.id));
      return id ? nodeId("client", String(id)) : null;
    }
    if (kind === "lobbying_firm") {
      const id = only(cited.map((f) => f.registrant?.id));
      const digits = /\d+/.exec(local)?.[0];
      if (!id || (!def && digits !== undefined && digits !== String(id))) return null;
      return nodeId("registrant", String(id));
    }
    if (kind === "lobbyist" && def) {
      const want = norm(def.label);
      const surname = !want.includes(" ");
      const hits = cited.flatMap(lobbyistsOf).filter((l) => (surname ? norm(l.last) === want : norm(`${l.first} ${l.last}`) === want));
      const id = only(hits.map((h) => h.id));
      return id ? nodeId("lobbyist", String(id)) : null;
    }
    if (kind === "bill" && def) {
      const m = /^(S|H\.?\s*R)\.?\s*(\d+)$/i.exec(def.label.trim());
      const congress = only(cited.map((f) => Math.floor((f.filing_year - 1787) / 2)));
      if (!m || !congress) return null;
      return nodeId("bill", `${(m[1] as string).replace(/[^A-Za-z]/g, "").toLowerCase()}${m[2]}-${congress}`);
    }
    return null;
  };

  const names = new Set<string>();
  for (const l of kept) {
    names.add(l.from);
    names.add(l.to);
  }
  for (const n of nodes.values()) if (n.kind !== "lead") names.add(n.local);
  for (const local of names) {
    const id = typed(local, nodes.get(local));
    if (id) ids.set(local, id);
    else problems.push(`${local}: cannot trace ${nodes.get(local) ? `${nodes.get(local)?.kind} "${nodes.get(local)?.label}"` : "undefined node"} to a filed identifier`);
  }

  const rels = new Map<string, Relationship>();
  for (const l of kept) {
    const f = ids.get(l.from);
    const t = ids.get(l.to);
    if (!f || !t) continue;
    const r = relationshipFor(f, t);
    if (r) rels.set(l.statement, r);
    else problems.push(`${l.statement}: no relationship for ${f} -> ${t}`);
  }
  if (problems.length > 0) throw new Error(`Cannot convert; ${problems.length} problem(s):\n${[...new Set(problems)].join("\n")}`);

  const dropped: Dropped[] = [];
  const droppedNames = new Set<string>(context.droppedNames);
  const out: string[] = [];
  const q = (s: string) => JSON.stringify(s);
  for (const line of lines) {
    const p = parseStatement(line);
    const drop = p && ((p.component === "MapNode" && leads.has(stringArg(p.args[0]) ?? "")) ||
      (p.component === "MapLink" && !kept.some((l) => l.statement === p.name)));
    if (p && drop) {
      dropped.push({ statement: p.name, line, reason: DROP_REASON });
      droppedNames.add(p.name);
      continue;
    }
    if (p?.component === "MapNode") {
      const def = nodes.get(stringArg(p.args[0]) ?? "") as NodeDef;
      out.push(`${p.name} = MapNode(${q(ids.get(def.local) as string)}, ${q(def.kind)}, ${q(def.label)}, null, "ground_truth")`);
    } else if (p?.component === "MapLink") {
      const l = kept.find((k) => k.statement === p.name) as LinkDef;
      const date = /\d{4}-\d{2}-\d{2}/.exec(l.label)?.[0];
      const tail = date ? `, null, null, ${q(date)}` : "";
      out.push(`${p.name} = MapLink(${q(ids.get(l.from) as string)}, ${q(ids.get(l.to) as string)}, ${q(rels.get(p.name) as string)}, ${q(`lda:${l.recordId}`)}, ${l.solid ? '"ground_truth"' : '"tentative"'}${tail})`);
    } else out.push(line);
  }
  const rebuilt = out.map((line) => (/^\s*\w+\s*=\s*(MapCanvas\(|\[)/.test(line) ? withoutNames(line, droppedNames) : line));
  return { text: convertPanel(rebuilt.join("\n"), cache), dropped, ids, droppedNames: new Set(dropped.map((d) => d.statement)) };
}

/** Removes dropped statement names from every `[a, b, c]` list on a canvas or list line. ponytail: these lists hold bare names, no strings, so a comma split is exact. */
function withoutNames(line: string, drop: ReadonlySet<string>): string {
  return line.replace(/\[([^[\]]*)\]/g, (_, inner: string) => `[${inner.split(",").map((n) => n.trim()).filter((n) => n !== "" && !drop.has(n)).join(", ")}]`);
}

/** Converts every reply in CONVERSIONS, handing a tap the typed ids of its context reply. */
export function convertAll(cache: readonly LdaFiling[], read: (name: string) => string): ReadonlyMap<string, Converted> {
  const done = new Map<string, Converted>();
  const get = (name: string): Converted => {
    const have = done.get(name);
    if (have) return have;
    const c = CONVERSIONS.find((x) => x.name === name);
    const parent = c?.context ? get(c.context) : null;
    const ctx: Context = parent ? { ids: parent.ids, droppedNames: parent.droppedNames } : NO_CONTEXT;
    const out = convertReply(read(name), cache, ctx);
    done.set(name, out);
    return out;
  };
  for (const c of CONVERSIONS) get(c.name);
  return done;
}

const SYNTHETIC_NODES = [
  { n: 'n20 = MapNode("client:71272", "organization", "ARENA PHYSICA (FKA ARENA TECHNOLOGIES, INC.)", null, "ground_truth")', l: 'l19 = MapLink("registrant:5357", "client:71272", "hired", "lda:710f425d-f3b8-4656-b7dd-bda284a1c395", "ground_truth")' },
  { n: 'n21 = MapNode("client:75353", "organization", "AIR SPACE INTELLIGENCE, INC.", null, "ground_truth")', l: 'l20 = MapLink("registrant:5357", "client:75353", "hired", "lda:33c922c4-8537-4237-9f2c-e4459ea3294c", "ground_truth")' },
  // BGR (registrant:5357) is a firm already on the first-answer map, so its links name an existing box.
] as const;

/** SYNTHETIC tap reply that adds 8 new nodes: the converted Sonnet tap plus two clients. For the cap test only. */
export function syntheticTap8(convertedTap: string): string {
  const lines = convertedTap.split("\n");
  const at = lines.findIndex((l) => l.startsWith("map = MapCanvas("));
  const added = [...SYNTHETIC_NODES.map((s) => s.n), ...SYNTHETIC_NODES.map((s) => s.l)];
  const canvas = (lines[at] as string).replace(/\[n1[^\]]*n19\]/, (m) => m.replace("n19]", "n19, n20, n21]")).replace(/l18\]\)/, "l18, l19, l20])");
  return [...lines.slice(0, at), ...added, canvas, ...lines.slice(at + 1)].join("\n");
}
