import { describe, expect, it } from "vitest";
import { createMapParser } from "@/lib/map/schema";
import { checkStream } from "@/lib/map/check-stream";
import type { StreamEvent } from "@/lib/stream/events";
import { chunked, GEMINI_TAP, lookupFromCache, nodeIdsOf, REPORTER, reply, SONNET_TAP, SYNTHETIC_TAP_8 } from "./helpers";

const run = async (text: string, o: { max?: number; existing?: readonly string[]; chunk?: number } = {}): Promise<StreamEvent[]> => {
  const out: StreamEvent[] = [];
  const deps = { lookup: lookupFromCache, maxNewNodes: o.max ?? 12, existingNodeIds: new Set(o.existing ?? []) };
  for await (const e of checkStream(chunked(text, o.chunk ?? 9999), deps)) out.push(e);
  return out;
};
const statementText = (es: StreamEvent[], target: "map" | "panel") =>
  es.flatMap((e) => (e.type === "statements" && e.target === target ? [e.text] : []));
const existingForTaps = nodeIdsOf(reply(REPORTER));

describe("checkStream", () => {
  it("passes a first answer: 12 nodes, 8 solid links, panel statements on the panel target", async () => {
    const es = await run(reply(REPORTER));
    const map = statementText(es, "map");
    expect(map.filter((s) => s.includes("MapNode(")).length).toBe(12);
    const links = map.filter((s) => s.includes("MapLink("));
    expect(links).toHaveLength(8);
    expect(links.every((l) => l.includes('"ground_truth"'))).toBe(true);
    expect(es.filter((e) => e.type === "link_dropped")).toEqual([]);
    expect(statementText(es, "panel").some((s) => s.startsWith("panel = Panel("))).toBe(true);
  });

  // Ruling 2 (2026-12-18): for a bill question the clients drawn are the ranked set the bill search gave the model; a client box
  // outside it is left off with its lines, the way an off-scope bill is. Filers and the rest are not limited.
  it("keeps only the ranked clients when a ranked set is given, and leaves the others off with their lines", async () => {
    const all = nodeIdsOf(reply(REPORTER)).filter((id) => id.startsWith("client:"));
    expect(all.length).toBeGreaterThan(1);
    const keep = new Set([all[0]!]);
    const out: StreamEvent[] = [];
    for await (const e of checkStream(chunked(reply(REPORTER), 9999), { lookup: lookupFromCache, maxNewNodes: 12, existingNodeIds: new Set(), onlyClients: () => keep })) out.push(e);
    const map = statementText(out, "map");
    for (const id of all.slice(1)) expect(map.some((t) => t.includes(`"${id}"`))).toBe(false);
    expect(map.some((t) => t.includes(`MapNode("${all[0]}"`))).toBe(true);
    expect(out.some((e) => e.type === "statement_dropped" && e.reason === "malformed")).toBe(false);
    // No ranked set yet (no bill search): nothing is limited.
    const free: StreamEvent[] = [];
    for await (const e of checkStream(chunked(reply(REPORTER), 9999), { lookup: lookupFromCache, maxNewNodes: 12, existingNodeIds: new Set(), onlyClients: () => null })) free.push(e);
    expect(statementText(free, "map").filter((t) => t.includes("MapNode(")).length).toBe(12);
  });

  it("gives the same events however the text is cut into chunks (timing of a link's turn may differ, its content may not)", async () => {
    const key = (es: StreamEvent[]) => es.map((e) => JSON.stringify(e)).sort();
    const whole = key(await run(reply(REPORTER)));
    expect(key(await run(reply(REPORTER), { chunk: 1 }))).toEqual(whole);
    expect(key(await run(reply(REPORTER), { chunk: 37 }))).toEqual(whole);
  });

  it("holds a link until the node it names is complete (forward reference, data rule 10)", async () => {
    const lines = reply(SONNET_TAP).split("\n");
    const links = lines.filter((l) => l.includes("= MapLink("));
    const rest = lines.filter((l) => !l.includes("= MapLink("));
    const text = [...links, ...rest].join("\n");
    const es = await run(text, { existing: existingForTaps });
    const order = es.flatMap((e) => (e.type === "statements" ? [e.text] : []));
    const last = (id: string) => order.findIndex((s) => s.includes(`MapNode("${id}"`));
    const linkAt = order.findIndex((s) => s.includes('MapLink("lobbyist:') && s.includes('"client:71744"'));
    expect(last("lobbyist:143330")).toBeGreaterThan(-1);
    expect(linkAt).toBeGreaterThan(last("lobbyist:143330"));
    expect(order.filter((s) => s.includes("MapLink(")).length).toBe(6);
  });

  it("reads the Gemini tap, whose links start at the registrant already on the map", async () => {
    const es = await run(reply(GEMINI_TAP), { max: 6, existing: [...existingForTaps, "registrant:314237"] });
    expect(statementText(es, "map").filter((s) => s.includes("MapLink(")).length).toBe(6);
    expect(es.filter((e) => e.type === "node_capped")).toEqual([]);
  });

  it("caps new nodes at maxNewNodes and drops links that touch a capped node", async () => {
    const es = await run(reply(SYNTHETIC_TAP_8), { max: 6, existing: existingForTaps });
    const capped = es.flatMap((e) => (e.type === "node_capped" ? [e.nodeId] : []));
    const map = statementText(es, "map");
    expect(map.filter((s) => s.includes("MapNode(")).length).toBe(6);
    expect(capped).toHaveLength(2);
    for (const id of capped) expect(map.some((s) => s.includes("MapLink(") && s.includes(`"${id}"`))).toBe(false);
  });

  it("existing nodes are not counted against the cap", async () => {
    const text = reply(REPORTER);
    const es = await run(text, { max: 12 });
    const again = await run(`${text}\n`, { max: 12, existing: nodeIdsOf(text) });
    expect(statementText(again, "map").filter((s) => s.includes("MapNode(")).length).toBe(0);
    expect(es.length).toBeGreaterThan(0);
  });

  it("ignores the model's own solid claim: a link its record does not show comes out dropped", async () => {
    const text = [
      'a = MapNode("registrant:76855", "lobbying_firm", "DLA PIPER LLP (US)", null, "ground_truth")',
      'b = MapNode("client:74403", "organization", "PATH ROBOTICS", null, "ground_truth")',
      // FANUC's filing (client 70592) does not show PATH (74403) although the model says ground_truth
      'l1 = MapLink("registrant:76855", "client:74403", "hired", "lda:0200656a-c22b-464c-a506-6fe1932e4dde", "ground_truth")',
      "",
    ].join("\n");
    const es = await run(text);
    expect(es.filter((e) => e.type === "link_dropped")).toEqual([
      { type: "link_dropped", from: "registrant:76855", to: "client:74403", recordRef: "lda:0200656a-c22b-464c-a506-6fe1932e4dde", reason: "record_does_not_show_link" },
    ]);
    expect(statementText(es, "map").some((s) => s.includes("MapLink("))).toBe(false);
  });

  it("rewrites a tentative claim to ground_truth when the record shows both ends", async () => {
    const text = [
      'a = MapNode("registrant:76855", "lobbying_firm", "DLA", null, "tentative")',
      'b = MapNode("client:70592", "organization", "FANUC", null, "tentative")',
      'l1 = MapLink("registrant:76855", "client:70592", "hired", "lda:0200656a-c22b-464c-a506-6fe1932e4dde", "tentative", null, null, "2026-01-15")',
      "",
    ].join("\n");
    const links = statementText(await run(text), "map").filter((s) => s.includes("MapLink("));
    expect(links).toEqual([
      // then the filing's own facts (Task 24a): a registration with no amount, period Q1 2026, registrant 76855, client 70592
      'l1 = MapLink("registrant:76855", "client:70592", "hired", "lda:0200656a-c22b-464c-a506-6fe1932e4dde", "ground_truth", null, null, "2026-01-15", null, null, "Q1 2026", 76855, 70592, "2026-01-15", false, false, "RR", "DLA PIPER LLP (US)", "FANUC AMERICA CORPORATION", "2026-01-15T09:13:11-05:00")\n',
    ]);
  });

  it("a web result (Exa) never becomes a solid line (rule 2), and a missing record is not on file", async () => {
    const text = [
      'a = MapNode("registrant:76855", "lobbying_firm", "DLA", null, "ground_truth")',
      'b = MapNode("client:70592", "organization", "FANUC", null, "ground_truth")',
      'l1 = MapLink("registrant:76855", "client:70592", "hired", "https://example.com/story", "ground_truth")',
      'l2 = MapLink("registrant:76855", "client:70592", "hired", "lda:00000000-0000-0000-0000-000000000000", "ground_truth")',
      "",
    ].join("\n");
    const es = await run(text);
    expect(es.flatMap((e) => (e.type === "link_dropped" ? [e.reason] : []))).toEqual(["record_not_on_file", "record_not_on_file"]);
    expect(statementText(es, "map").some((s) => s.includes("MapLink("))).toBe(false);
  });

  it("ignores the model's tier on a node too: every new node comes out tentative", async () => {
    const text = 'a = MapNode("client:70592", "organization", "FANUC", null, "ground_truth")\n';
    expect(statementText(await run(text), "map")).toEqual(['a = MapNode("client:70592", "organization", "FANUC", null, "tentative")\n']);
  });

  it("drops a panel statement that smuggles in a map element, and keeps text that merely mentions one", async () => {
    const text = [
      'p = Panel("x", [t])',
      't = TextBlock("see MapNode(\\"client:1\\") here")',
      'sneaky = Panel("y", [MapLink("client:1", "client:2", "hired", "lda:u", "ground_truth")])',
      "",
    ].join("\n");
    // the TextBlock only mentions MapNode( inside a string, which is text, not an element; the real MapLink is dropped
    expect(statementText(await run(text), "panel")).toEqual(['p = Panel("x", [t])\n', 't = TextBlock("see MapNode(\\"client:1\\") here")\n']);
  });

  describe("a space before the paren is still a call (lang-core accepts it)", () => {
    const heads = [
      'a = MapNode("registrant:76855", "lobbying_firm", "DLA", null, "ground_truth")',
      'b = MapNode("client:74403", "organization", "PATH", null, "ground_truth")',
    ];
    it("a spaced MapLink is checked like any other: unbacked is dropped, not sent to the panel", async () => {
      const text = [...heads, 'l = MapLink ("registrant:76855", "client:74403", "hired", "lda:0200656a-c22b-464c-a506-6fe1932e4dde", "ground_truth")', ""].join("\n");
      const es = await run(text);
      expect(es.filter((e) => e.type === "link_dropped")).toHaveLength(1);
      expect(statementText(es, "panel")).toEqual([]);
      expect(statementText(es, "map").some((t) => t.includes("MapLink"))).toBe(false);
    });
    it("a spaced MapNode gets the tentative rewrite", async () => {
      const text = 'n = MapNode\t("client:70592", "organization", "FANUC", null, "ground_truth")\nm = MapNode ("client:1", "organization", "X", null, "ground_truth")\n';
      expect(statementText(await run(text), "map")).toEqual([
        'n = MapNode("client:70592", "organization", "FANUC", null, "tentative")\n',
        'm = MapNode("client:1", "organization", "X", null, "tentative")\n',
      ]);
    });
    it("a panel statement carrying a spaced MapLink is dropped", async () => {
      const text = 'p = Panel("y", [MapLink ("client:1", "client:2", "hired", "lda:u", "ground_truth")])\nq = TextBlock("ok")\n';
      expect(statementText(await run(text), "panel")).toEqual(['q = TextBlock("ok")\n']);
    });
  });

  describe("lang-core decides what is a map statement (fix round 3)", () => {
    const parser = createMapParser();
    /** Oracle: does lang-core's own parser turn this statement into a MapNode or MapLink element? */
    const isMapElement = (stmt: string): boolean => {
      const name = stmt.slice(0, stmt.indexOf("=")).trim();
      const r = parser.parse(`${stmt}\nroot = MapCanvas([${name}], [${name}])`);
      const root = r.root as unknown as { props: { nodes?: { typeName: string }[]; links?: { typeName: string }[] } } | null;
      return [...(root?.props.nodes ?? []), ...(root?.props.links ?? [])].some((e) => e.typeName === "MapNode" || e.typeName === "MapLink");
    };
    const NODE = '"client:1", "organization", "A", null, "ground_truth"';
    const LINK = '"client:1", "registrant:2", "hired", "lda:00000000-0000-0000-0000-000000000000", "ground_truth"';
    const statement = (c: string, gap: string) => (c === "MapLink" ? `l = MapLink${gap}(${LINK})` : `n = MapNode${gap}(${NODE})`);
    const panelOf = async (text: string) => {
      const es = await run(`${text}\n`);
      return { es, panel: statementText(es, "panel"), map: statementText(es, "map") };
    };
    const NAMED: [string, string][] = [
      ["U+0000", "\u0000"], ["U+0001", "\u0001"], ["U+001F", "\u001f"], ["U+200B", "\u200b"], ["$", "$"], [";", ";"],
      ["@", "@"], ["NBSP", "\u00a0"], ["U+2003", "\u2003"], ["space", " "], ["tab", "\t"],
    ];

    it.each(NAMED)("a MapLink or MapNode with %s before the paren is checked or dropped, never sent to the panel", async (_name, gap) => {
      for (const c of ["MapLink", "MapNode"]) {
        const text = statement(c, gap);
        const { es, panel, map } = await panelOf(text);
        expect(panel, `${c} gap ${JSON.stringify(gap)}`).toEqual([]);
        expect(map.join("")).not.toContain('"ground_truth"'); // an unbacked link is dropped; a node comes out tentative
        if (c === "MapLink") expect(es.some((e) => e.type === "link_dropped")).toBe(true);
        else expect(es.every((e) => e.type !== "statements" || !e.text.includes("ground_truth"))).toBe(true);
      }
    });

    it("a statement lang-core reads as a map element but we cannot read is dropped with an event", async () => {
      const { es } = await panelOf(statement("MapLink", "\u0000"));
      expect(es).toContainEqual(expect.objectContaining({ type: "link_dropped", reason: "malformed" }));
      const node = await panelOf(statement("MapNode", "\u0000"));
      expect(node.es).toContainEqual(expect.objectContaining({ type: "statement_dropped", reason: "malformed" }));
    });

    it("a panel statement with a map element anywhere in it is dropped", async () => {
      const { panel } = await panelOf('p = Panel("y", [MapLink\u200b("client:1", "client:2", "hired", "lda:u", "ground_truth")])');
      expect(panel).toEqual([]);
    });

    it("sweep: no BMP code unit before the paren gets a map element onto the panel", async () => {
      const started = performance.now();
      let mapElements = 0;
      for (let cu = 0; cu <= 0xffff; cu++) {
        if ((cu >= 0xd800 && cu <= 0xdfff) || cu === 0x0a || cu === 0x0d || cu === 0x2028 || cu === 0x2029) continue;
        const gap = String.fromCharCode(cu);
        for (const c of ["MapLink", "MapNode"]) {
          const text = statement(c, gap);
          const el = isMapElement(text);
          if (el) mapElements++;
          const { panel } = await panelOf(text);
          if (el) expect(panel, `U+${cu.toString(16)} ${c}`).toEqual([]);
        }
      }
      console.log(`sweep: ${mapElements} gap/component cases were map elements per lang-core; ${Math.round(performance.now() - started)} ms`);
      expect(mapElements).toBeGreaterThan(0);
    }, 120_000);
  });
});
