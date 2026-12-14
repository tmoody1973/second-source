import { describe, expect, it } from "vitest";
import { createMapParser } from "@/lib/map/schema";
import { mergeMap } from "@/lib/map/merge";
import { completeStatements, splitByRoot } from "@/lib/map/statements";
import { GEMINI_TAP, nodeIdsOf, REPORTER, reply, SONNET_TAP } from "./helpers";

type El = { props: { nodes?: { props: { id: string } }[]; links?: { props: { from: string; to: string } }[] } };
const parser = createMapParser();
const read = (program: string) => {
  const r = parser.parse(program);
  const root = r.root as unknown as El | null;
  return {
    errors: r.meta.errors.filter((e) => e.severity !== "warning"),
    unresolved: r.meta.unresolved,
    nodes: (root?.props.nodes ?? []).map((n) => n.props.id),
    links: (root?.props.links ?? []).map((l) => l.props),
  };
};

describe("mergeMap (decision 001: never a broken map)", () => {
  it("at every character offset of the first answer the map parses and every link has both ends", () => {
    const text = reply(REPORTER);
    const started = performance.now();
    let widest = 0;
    for (let i = 0; i <= text.length; i++) {
      const program = mergeMap("", splitByRoot(completeStatements(text.slice(0, i)).complete).map);
      const m = read(program);
      expect(m.errors, `offset ${i}`).toEqual([]);
      expect(m.unresolved, `offset ${i}`).toEqual([]);
      const ids = new Set(m.nodes);
      for (const l of m.links) {
        expect(ids.has(l.from) && ids.has(l.to), `offset ${i}: ${l.from} -> ${l.to}`).toBe(true);
      }
      widest = Math.max(widest, m.nodes.length);
    }
    console.log(`every-offset merge test: ${text.length + 1} offsets in ${Math.round(performance.now() - started)} ms`);
    expect(widest).toBe(12);
  });

  it("at full length the map has the node set of the uncut reply", () => {
    const text = reply(REPORTER);
    const program = mergeMap("", splitByRoot(completeStatements(`${text}\n`).complete).map);
    expect(new Set(read(program).nodes)).toEqual(new Set(nodeIdsOf(text)));
    expect(read(program).links).toHaveLength(8);
  });

  it("never removes a node or link already on the map, and de-duplicates", () => {
    const first = mergeMap("", splitByRoot(completeStatements(`${reply(REPORTER)}\n`).complete).map);
    const before = read(first);
    const tap = splitByRoot(completeStatements(`${reply(SONNET_TAP)}\n`).complete).map;
    const after = read(mergeMap(first, tap));
    expect(after.nodes).toEqual(expect.arrayContaining(before.nodes));
    expect(after.nodes.length).toBe(before.nodes.length + 6);
    expect(after.links.length).toBeGreaterThan(before.links.length);
    expect(after.errors).toEqual([]);
    // same incoming twice changes nothing
    expect(mergeMap(mergeMap(first, tap), tap)).toBe(mergeMap(first, tap));
    // an incoming reply that leaves nodes out cannot remove them
    expect(read(mergeMap(first, [])).nodes).toEqual(before.nodes);
  });

  it("keeps both branches when two taps arrive, even when statement names collide", () => {
    const base = mergeMap("", ['a = MapNode("client:1", "organization", "One", null, "ground_truth")']);
    const t1 = mergeMap(base, ['a = MapNode("client:2", "organization", "Two", null, "ground_truth")']);
    const t2 = mergeMap(t1, ['a = MapNode("client:3", "organization", "Three", null, "ground_truth")']);
    expect(read(t2).nodes).toEqual(["client:1", "client:2", "client:3"]);
  });

  it("skips a link whose end is not on the map, and reads a Gemini tap (variable lists) without error", () => {
    const orphan = mergeMap("", ['l = MapLink("client:1", "client:2", "hired", "lda:u", "ground_truth")']);
    expect(read(orphan).links).toEqual([]);
    const g = mergeMap("", splitByRoot(completeStatements(`${reply(GEMINI_TAP)}\n`).complete).map);
    expect(read(g).errors).toEqual([]);
  });
});
