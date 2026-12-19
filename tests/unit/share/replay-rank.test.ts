// Concern 8 (2026-12-18, decision 039): a bill map's rank order travels in the client boxes' own statements, written by the server
// after the record check, so a saved or shared copy replayed with no ranked notice is ordered by rank, as the live map was.
import { describe, expect, it } from "vitest";
import { checkStream, type NodeFacts } from "@/lib/map/check-stream";
import { mapScene } from "@/lib/map/layout";
import { readMap } from "@/lib/learn/from-map";
import { replay, type Segment } from "@/lib/share/replay";
import type { StreamEvent } from "@/lib/stream/events";

// Test records only (never shown in the app): ids and names stand in for filed parties.
const reply = [
  'a = MapNode("client:1", "organization", "CLIENT ONE", null, "tentative")',
  'b = MapNode("client:2", "organization", "CLIENT TWO", null, "tentative", null, 1, 99, 99, 99)', // the model's extra arguments go
  'c = MapNode("client:3", "organization", "CLIENT THREE", null, "tentative")',
].join("\n");
const facts = new Map<string, NodeFacts>([
  ["client:3", { rank: 1, familyForms: 7, familyRecords: 4, notDrawn: 0 }],
  ["client:2", { rank: 2, familyForms: 7, familyRecords: 4, notDrawn: 1 }],
  ["client:1", { rank: 3, familyForms: 2, familyRecords: 1, notDrawn: 0 }],
]);

async function served(): Promise<StreamEvent[]> {
  const out: StreamEvent[] = [];
  const deps = { lookup: async () => new Map(), maxNewNodes: 12, existingNodeIds: new Set<string>(), nodeFacts: (id: string) => facts.get(id) ?? null };
  for await (const e of checkStream((async function* () { yield reply; })(), deps)) out.push(e);
  return out;
}

describe("a saved bill map keeps its rank order", () => {
  it("the server writes each ranked box's rank and family counts after the model's arguments, and drops the model's own", async () => {
    const text = (await served()).flatMap((e) => (e.type === "statements" ? [e.text.trim()] : []));
    expect(text).toContain('b = MapNode("client:2", "organization", "CLIENT TWO", null, "tentative", null, 2, 7, 4, 1)');
    expect(text).toContain('c = MapNode("client:3", "organization", "CLIENT THREE", null, "tentative", null, 1, 7, 4, 0)');
  });

  it("a replayed copy with no ranked notice orders the organization column by rank, not by the order the boxes came", async () => {
    const all = await served();
    expect(all.some((e) => e.type === "ranked")).toBe(false);
    const events = all.filter((e) => e.type === "statements");
    const saved: Segment = { kind: "first", nodeId: null, person: "reporter", events: [{ type: "statements", target: "map", text: "root = MapCanvas([], [])" }, ...events] };
    const { nodes, links } = readMap(replay([saved]).map);
    expect(nodes.map((n) => [n.id, n.rank, n.notDrawn])).toEqual([["client:1", 3, 0], ["client:2", 2, 1], ["client:3", 1, 0]]);
    const column = mapScene(nodes, links).boxes.filter((b) => b.column === 1).sort((a, b) => a.y - b.y).map((b) => b.id);
    expect(column).toEqual(["client:3", "client:2", "client:1"]);
  });
});
