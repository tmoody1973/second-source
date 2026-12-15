// Fix round 4: lang-core is the only lexer. A second lexer that disagrees with lang-core about where a statement
// ends (or where a string starts) let an unchecked MapLink ride inside a checked one.
import { split, tokenize } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import type { NodeId, RecordRef, Relationship } from "@/lib/domain";
import { checkLink } from "@/lib/map/check-link";
import { checkStream } from "@/lib/map/check-stream";
import { createMapParser } from "@/lib/map/schema";
import type { StreamEvent } from "@/lib/stream/events";
import {
  cachedRecords, chunked, GEMINI_DEEPER, GEMINI_TAP, lookupFromCache, nodeIdsOf, NO_RECORDS, REPORTER, reply,
  SONNET_DEEPER, SONNET_TAP, SYNTHETIC_TAP_8,
} from "./helpers";

const run = async (text: string, chunk = 9999, existing: readonly string[] = []): Promise<StreamEvent[]> => {
  const out: StreamEvent[] = [];
  const deps = { lookup: lookupFromCache, maxNewNodes: 12, existingNodeIds: new Set(existing) };
  for await (const e of checkStream(chunked(text, chunk), deps)) out.push(e);
  return out;
};
const mapText = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" && e.target === "map" ? [e.text] : [])).join("");
const panelText = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" && e.target === "panel" ? [e.text] : [])).join("");

type El = { typeName?: string; props?: Record<string, unknown> };
const parser = createMapParser();

/** Every MapLink element lang-core's own parser finds anywhere in the emitted map text. */
function linkElements(emitted: string): Record<string, unknown>[] {
  const names = split(tokenize(emitted)).map((s) => s.id).join(", ");
  const r = parser.parse(`${emitted}\nroot = MapCanvas([${names}], [${names}])`);
  const found: Record<string, unknown>[] = [];
  const seen = new Set<unknown>();
  const walk = (v: unknown): void => {
    if (v === null || typeof v !== "object" || seen.has(v)) return;
    seen.add(v);
    const el = v as El;
    if (el.typeName === "MapLink" && el.props) found.push(el.props);
    for (const child of Object.values(v as Record<string, unknown>)) walk(child);
  };
  walk(r.root);
  return found;
}

/** Oracle: each MapLink on the map is one checkLink approved, with the tier checkLink gave it. */
function expectOnlyCheckedLinks(es: StreamEvent[]): number {
  const records = cachedRecords();
  const links = linkElements(mapText(es));
  for (const l of links) {
    const ref = String(l.recordRef) as RecordRef;
    const v = checkLink(
      { from: String(l.from) as NodeId, to: String(l.to) as NodeId, recordRef: ref, relationship: l.relationship as Relationship },
      records.get(ref) ?? null,
    );
    expect(v.verdict, JSON.stringify(l)).not.toBe("dropped");
    expect(l.tier, JSON.stringify(l)).toBe(v.verdict === "solid" ? "ground_truth" : "tentative");
  }
  return links.length;
}

const NODES = [
  'a = MapNode("registrant:76855", "lobbying_firm", "DLA", null, "ground_truth")',
  'f = MapNode("client:70592", "organization", "FANUC", null, "ground_truth")',
  'x = MapNode("client:1", "organization", "X", null, "ground_truth")',
  'y = MapNode("client:2", "organization", "Y", null, "ground_truth")',
].join("\n");
const BACKED = '"registrant:76855", "client:70592", "hired", "lda:0200656a-c22b-464c-a506-6fe1932e4dde", "ground_truth", null, null, "2026-01-15"';
const UNBACKED = '"client:1", "client:2", "hired", "lda:00000000-0000-0000-0000-000000000000", "ground_truth", null, "a\\"b", null';
const withNodes = (body: string) => `${NODES}\n${body}\n`;

const ADVERSARIAL: [string, string][] = [
  ["reviewer bypass: a quote inside a // comment", withNodes(`b = MapLink(${BACKED}) // a"\nz = MapLink(${UNBACKED})`)],
  ["a quote inside a # comment", withNodes(`b = MapLink(${BACKED}) # a"\nz = MapLink(${UNBACKED})`)],
  ["an apostrophe inside a comment", withNodes(`b = MapLink(${BACKED}) // it's\nz = MapLink(${UNBACKED})`)],
  ["a backtick inside a comment", withNodes(`b = MapLink(${BACKED}) // \`"\nz = MapLink(${UNBACKED})`)],
  ["a single-quoted string lang-core reads and we must not split", withNodes(`z = MapLink(${UNBACKED.replace('"a\\"b"', `'x", "y'`)})`)],
  ["two MapLinks on one line (semicolon)", withNodes(`b = MapLink(${BACKED}); z = MapLink(${UNBACKED})`)],
  ["two MapLinks on one line (comma)", withNodes(`b = MapLink(${BACKED}), MapLink(${UNBACKED})`)],
  ["a MapLink nested in a MapLink", withNodes(`b = MapLink(${BACKED.replace("null, null", `null, MapLink(${UNBACKED})`)})`)],
  ["a MapNode in a sublabel slot", 'n = MapNode("client:1", "organization", "A", MapNode("client:2", "organization", "B", null, "ground_truth"), "tentative")\n'],
  ["a ternary continuation line", withNodes(`b = MapLink(${BACKED})\n? MapLink(${UNBACKED}) : null`)],
];

describe("lang-core is the only lexer for map statements (fix round 4)", () => {
  it("reviewer bypass: the unchecked MapLink z never reaches the map, and the comment does not hide b", async () => {
    const [, text] = ADVERSARIAL[0] as [string, string];
    const es = await run(text);
    expect(mapText(es)).not.toContain("lda:00000000");
    expect(es).toContainEqual(expect.objectContaining({ type: "link_dropped", from: "client:1", to: "client:2" }));
    const links = linkElements(mapText(es));
    expect(links.map((l) => [l.from, l.to, l.tier])).toEqual([["registrant:76855", "client:70592", "ground_truth"]]);
    expectOnlyCheckedLinks(es);
  });

  it.each(ADVERSARIAL)("%s: only checked links reach the map, nothing map-like reaches the panel", async (_name, text) => {
    const key = (es: StreamEvent[]) => es.map((e) => JSON.stringify(e)).sort();
    const whole = key(await run(text));
    for (const chunk of [1, 37, 9999]) {
      const es = await run(text, chunk);
      expect(key(es), `chunk ${chunk}`).toEqual(whole); // lang-core's boundaries, not the chunking, decide
      expectOnlyCheckedLinks(es);
      expect(mapText(es)).not.toContain("lda:00000000");
      expect(panelText(es)).not.toMatch(/Map(Link|Node|Canvas)/);
    }
  });

  it("two MapLinks on one line are one malformed statement: dropped with an event", async () => {
    const es = await run(withNodes(`b = MapLink(${BACKED}); z = MapLink(${UNBACKED})`));
    expect(es).toContainEqual(expect.objectContaining({ type: "link_dropped", reason: "malformed" }));
    expect(linkElements(mapText(es))).toEqual([]);
  });

  it("a MapLink nested in a MapLink is dropped as malformed", async () => {
    const es = await run(withNodes(`b = MapLink(${BACKED.replace("null, null", `null, MapLink(${UNBACKED})`)})`));
    expect(es).toContainEqual(expect.objectContaining({ type: "link_dropped", reason: "malformed" }));
    expect(linkElements(mapText(es))).toEqual([]);
  });

  it("a MapNode in a sublabel slot is dropped as malformed", async () => {
    const [, text] = ADVERSARIAL[8] as [string, string];
    const es = await run(text);
    expect(es).toEqual([{ type: "statement_dropped", name: "n", reason: "malformed" }]);
  });

  it("a statement left unfinished at the end of the stream is dropped with an event, never silently", async () => {
    const node = await run('a = MapNode("client:1", "organization", "A"');
    expect(node).toEqual([{ type: "statement_dropped", name: "a", reason: "malformed" }]);
    // Fix round 4: the next head line closes the broken statement, so it breaks only itself and the node after it is kept.
    const text = await run('t = TextBlock("never closed\nn = MapNode("client:1", "organization", "A", null, "tentative")\n');
    expect(text).toEqual([
      { type: "statement_dropped", name: "t", reason: "malformed" },
      { type: "statements", target: "map", text: 'n = MapNode("client:1", "organization", "A", null, "tentative")\n' },
    ]);
  });

  it("oracle over every test input: each MapLink lang-core finds on the map is one checkLink approved", async () => {
    const existing = nodeIdsOf(reply(REPORTER));
    const inputs: [string, readonly string[]][] = [
      [reply(REPORTER), []], [reply(NO_RECORDS), []], [reply(SONNET_DEEPER), existing], [reply(GEMINI_DEEPER), existing],
      [reply(SONNET_TAP), existing], [reply(GEMINI_TAP), [...existing, "registrant:314237"]], [reply(SYNTHETIC_TAP_8), existing],
      ...ADVERSARIAL.map(([, t]): [string, readonly string[]] => [t, []]),
    ];
    let total = 0;
    for (const [text, ex] of inputs) total += expectOnlyCheckedLinks(await run(text, 9999, ex));
    expect(total).toBeGreaterThan(8);
  });
});
