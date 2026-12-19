import { describe, expect, it } from "vitest";
import { checkStream } from "@/lib/map/check-stream";
import { FIRST_ANSWER_MAX_NEW_NODES, TAP_MAX_NEW_NODES } from "@/lib/openui/caps";
import type { StreamEvent } from "@/lib/stream/events";
import { chunked, lookupFromCache, nodeIdsOf, REPORTER, reply, SYNTHETIC_TAP_8 } from "./helpers";

const run = async (text: string, max = 12, existing: string[] = []): Promise<StreamEvent[]> => {
  const out: StreamEvent[] = [];
  for await (const e of checkStream(chunked(text, 9999), { lookup: lookupFromCache, maxNewNodes: max, existingNodeIds: new Set(existing) })) out.push(e);
  return out;
};
const REF = "lda:0200656a-c22b-464c-a506-6fe1932e4dde";

describe("a lead the model writes is dropped, with every link touching it", () => {
  const base = [
    'n1 = MapNode("registrant:76855", "lobbying_firm", "DLA PIPER LLP (US)", null, "tentative")',
    'n2 = MapNode("client:70592", "organization", "FANUC AMERICA CORPORATION", null, "tentative")',
    'n3 = MapNode("lead:made-up", "lead", "Shared lobbyists", null, "lead")',
    `l1 = MapLink("registrant:76855", "client:70592", "hired", "${REF}", "tentative")`,
    `l2 = MapLink("lead:made-up", "client:70592", "hired", "${REF}", "tentative")`,
  ];

  for (const [name, order] of [["in order", base], ["links first", [base[3] as string, base[4] as string, ...base.slice(0, 3)]]] as const) {
    it(`${name}: the lead node and its link are dropped with reason model_wrote_lead; the real link stays solid`, async () => {
      const es = await run(order.join("\n"));
      expect(es).toContainEqual({ type: "statement_dropped", name: "n3", reason: "model_wrote_lead" });
      expect(es).toContainEqual({ type: "link_dropped", from: "lead:made-up", to: "client:70592", recordRef: REF, reason: "model_wrote_lead" });
      const texts = es.flatMap((e) => (e.type === "statements" ? [e.text] : []));
      expect(texts.some((t) => t.includes('"lead"'))).toBe(false);
      expect(texts.filter((t) => t.includes("MapLink(") && t.includes('"ground_truth"'))).toHaveLength(1);
    });
  }

  it("a lead does not use up one of the new-node slots", async () => {
    const es = await run(base.join("\n"), 2);
    expect(es.filter((e) => e.type === "node_capped")).toEqual([]);
  });

  it("the saved first answer is unchanged by the rule", async () => {
    const es = await run(reply(REPORTER));
    expect(es.filter((e) => e.type === "statement_dropped" || e.type === "link_dropped")).toEqual([]);
  });
});

describe("the caps", () => {
  it("are 12 for a first answer and 6 for a tap", () => {
    expect([FIRST_ANSWER_MAX_NEW_NODES, TAP_MAX_NEW_NODES]).toEqual([12, 6]);
  });
  it("checkStream with TAP_MAX_NEW_NODES keeps 6 of 8 new nodes", async () => {
    const es = await run(reply(SYNTHETIC_TAP_8), TAP_MAX_NEW_NODES, nodeIdsOf(reply(REPORTER)));
    expect(es.flatMap((e) => (e.type === "statements" && e.text.includes("MapNode(") ? [1] : []))).toHaveLength(6);
    expect(es.filter((e) => e.type === "node_capped")).toHaveLength(2);
  });
});

describe("the model's node kinds", () => {
  it("are every kind but lead", async () => {
    const { MODEL_NODE_KINDS } = await import("@/lib/map/schema");
    const { NODE_KINDS } = await import("@/lib/domain");
    expect([...MODEL_NODE_KINDS]).toEqual(NODE_KINDS.filter((k) => k !== "lead"));
  });
});

describe("a model node is kept only if its kind is an allowed literal", () => {
  const good = [
    'n1 = MapNode("registrant:76855", "lobbying_firm", "DLA PIPER LLP (US)", null, "tentative")',
    'n2 = MapNode("client:70592", "organization", "FANUC AMERICA CORPORATION", null, "tentative")',
  ];
  const cases: [string, string[], "model_wrote_lead" | "malformed"][] = [
    ["a reference that holds lead", ['k = "lead"', 'n3 = MapNode("lead:a", k, "X", null, "tentative")'], "malformed"],
    ["a null kind", ['n3 = MapNode("lead:a", null, "X", null, "tentative")'], "malformed"],
    ["a number kind", ['n3 = MapNode("lead:a", 3, "X", null, "tentative")'], "malformed"],
    ['"Lead"', ['n3 = MapNode("lead:a", "Lead", "X", null, "tentative")'], "model_wrote_lead"],
    ['" lead"', ['n3 = MapNode("lead:a", " lead", "X", null, "tentative")'], "model_wrote_lead"],
    ['"lead "', ['n3 = MapNode("lead:a", "lead ", "X", null, "tentative")'], "model_wrote_lead"],
    ['an unknown kind "planet"', ['n3 = MapNode("lead:a", "planet", "X", null, "tentative")'], "malformed"],
    ["no kind at all", ['n3 = MapNode("lead:a")'], "malformed"],
  ];
  const link = `l2 = MapLink("lead:a", "client:70592", "hired", "${REF}", "tentative")`;
  const real = `l1 = MapLink("registrant:76855", "client:70592", "hired", "${REF}", "tentative")`;

  for (const [name, node, reason] of cases) {
    for (const [order, lines] of [["nodes first", [...good, ...node, real, link]], ["links first", [real, link, ...node, ...good]]] as const) {
      it(`${name}, ${order}: the node and its link are dropped (${reason}); the real link stays solid`, async () => {
        const es = await run(lines.join("\n"));
        expect(es.some((e) => e.type === "statement_dropped" && e.name === "n3" && e.reason === reason)).toBe(true);
        expect(es).toContainEqual({ type: "link_dropped", from: "lead:a", to: "client:70592", recordRef: REF, reason });
        const texts = es.flatMap((e) => (e.type === "statements" ? [e.text] : []));
        expect(texts.some((t) => t.includes("lead:a"))).toBe(false);
        expect(texts.filter((t) => t.includes("MapLink(") && t.includes('"ground_truth"'))).toHaveLength(1);
        expect(texts.filter((t) => t.includes("MapNode("))).toHaveLength(2);
      });
    }
  }
});
