import { createParser } from "@openuidev/react-lang";
import { describe, expect, it } from "vitest";
import { checkStream } from "@/lib/map/check-stream";
import { FIRST_ANSWER_MAX_NEW_NODES, TAP_MAX_NEW_NODES } from "@/lib/openui/caps";
import { libraryForPrompt } from "@/lib/openui/prompt-library";
import { PERSONS } from "@/lib/openui/persons-core";
import { FIRST_ANSWER_EXAMPLE, PANEL_EXAMPLE, PANEL_EXAMPLE_GIVEN, promptFor } from "@/lib/openui/prompts";
import { factRows } from "@/lib/panel/rows";
import { panelFigures } from "@/lib/panel/statements";
import type { StreamEvent } from "@/lib/stream/events";
import { cachedRecords, chunked, lookupFromCache } from "../map/helpers";

const KINDS = ["first_answer", "panel", "tap_map"] as const;

describe("promptFor", () => {
  it("tap_map asks for at most 6 new nodes and describes no panel component", () => {
    const p = promptFor("tap_map", "reporter");
    expect(p).toContain("at most 6 new nodes");
    expect(p).not.toContain("Panel");
    expect(p).not.toContain("Stack");
    expect(p).not.toContain("LeadCard");
  });

  it("first_answer asks for the map then the panel, with the 12-node sentence", () => {
    const p = promptFor("first_answer", "reporter");
    expect(p).toContain("At most 12 new nodes per reply");
    expect(p).toContain("root = Stack(");
    expect(p).toMatch(/Panel\(/);
  });

  it("panel writes only the panel: no map component signatures, one default per node kind", () => {
    const p = promptFor("panel", "reporter");
    expect(p).not.toContain("MapNode(");
    expect(p).not.toContain("MapLink(");
    for (const kind of ["Organization", "Member of Congress", "Lobbyist", "Lobbying firm", "Committee", "Bill"]) expect(p).toContain(kind);
  });

  for (const kind of KINDS) {
    for (const person of PERSONS) {
      it(`${kind} / ${person}: no sample names, says "lobbied on", names NoRecords`, () => {
        const p = promptFor(kind, person);
        expect(p).not.toMatch(/Acme|Sen\. Example|Harbor Street/);
        expect(p).toContain("lobbied on");
        expect(p).toContain("NoRecords");
      });
    }
  }

  it("teaches the typed id forms and says tentative, never a made-up tier", () => {
    const p = promptFor("first_answer", "reporter");
    for (const s of ["client:<", "registrant:<", "lobbyist:<", "bill:<", "lda:<filing_uuid>", '"tentative"', "lists_lobbyist"]) expect(p).toContain(s);
  });

  it("never lets the model write a lead, a LeadCard or CheckSteps of its own", () => {
    const p = promptFor("first_answer", "reporter");
    expect(p).toMatch(/never write a MapNode with kind "lead"/i);
    expect(p).toMatch(/only for leads supplied in the records/i);
  });

  it("Everyone's panel and first answer are the reporter's prompts plus the plain-English rule (Task 31)", () => {
    for (const kind of ["panel", "first_answer"] as const) {
      const [e, r] = [promptFor(kind, "everyone"), promptFor(kind, "reporter")];
      expect(e).toContain("PLAIN ENGLISH");
      expect(r).not.toContain("PLAIN ENGLISH");
      expect(e).toMatch(/short sentences/i);
      expect(e).toContain("July to September 2026");
    }
  });

  it("Everyone's panel prompt keeps the app's summary sentence first, and never writes it again", () => {
    const p = promptFor("panel", "everyone");
    expect(p).toContain("summary");
    expect(p).toMatch(/summary first/i);
  });

  it("the broadcast panel prompt does not offer forms or editors", () => {
    const p = promptFor("panel", "broadcast");
    for (const c of ["EntityPicker", "NearMatch", "CheckSteps", "CallSheet"]) expect(p).not.toContain(c);
  });
});

// The guard against prompt/checker drift (decision 019): the MapNode and MapLink lines the prompt itself shows
// must pass the server's checker, and the link must come out solid.
const shownLines = (prompt: string) => prompt.split("\n").filter((l) => /^\w+ = Map(Node|Link)\(/.test(l));
const run = async (text: string, existing: string[]): Promise<StreamEvent[]> => {
  const out: StreamEvent[] = [];
  const deps = { lookup: lookupFromCache, maxNewNodes: 12, existingNodeIds: new Set(existing) };
  for await (const e of checkStream(chunked(text, 9999), deps)) out.push(e);
  return out;
};

describe("the prompt's own example lines go through checkStream", () => {
  it("first_answer: every example link is accepted as ground_truth, none dropped", async () => {
    const lines = shownLines(promptFor("first_answer", "reporter"));
    expect(lines.some((l) => l.includes("MapNode("))).toBe(true);
    expect(lines.some((l) => l.includes("MapLink("))).toBe(true);
    const es = await run(lines.join("\n"), []);
    expect(es.filter((e) => e.type === "link_dropped")).toEqual([]);
    const links = es.flatMap((e) => (e.type === "statements" && e.text.includes("MapLink(") ? [e.text] : []));
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((l) => l.includes('"ground_truth"'))).toBe(true);
  });

  it("tap_map: the example link to a node already on the map is accepted as ground_truth", async () => {
    const lines = shownLines(promptFor("tap_map", "reporter"));
    const es = await run(lines.join("\n"), ["client:71744"]);
    expect(es.filter((e) => e.type === "link_dropped" || e.type === "node_capped")).toEqual([]);
    const links = es.flatMap((e) => (e.type === "statements" && e.text.includes("MapLink(") ? [e.text] : []));
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((l) => l.includes('"ground_truth"'))).toBe(true);
  });
});

describe("what the prompts promise matches the code", () => {
  it("the numbers in the prompts are the caps checkStream is given", () => {
    expect(Number(/at most (\d+) new nodes/.exec(promptFor("tap_map", "reporter"))?.[1])).toBe(TAP_MAX_NEW_NODES);
    expect(Number(/At most (\d+) new nodes per reply/.exec(promptFor("first_answer", "reporter"))?.[1])).toBe(FIRST_ANSWER_MAX_NEW_NODES);
  });

  it('no prompt lists "lead" as a MapNode kind', () => {
    for (const kind of KINDS) for (const person of PERSONS) {
      const sig = promptFor(kind, person).split("\n").find((l) => l.startsWith("MapNode("));
      if (kind !== "panel") expect(sig).toBeDefined();
      const kinds = /kind: (.*?), label:/.exec(sig ?? "")?.[1] ?? "";
      if (kind !== "panel") expect(kinds).toContain('"organization"');
      expect(kinds).not.toContain('"lead"');
    }
  });
});

describe("the first-answer example", () => {
  it("is shown in the prompt and parses against the library with nothing unresolved or orphaned", () => {
    expect(promptFor("first_answer", "reporter")).toContain(FIRST_ANSWER_EXAMPLE);
    const lib = libraryForPrompt("reporter", "full");
    const { root, meta } = createParser(lib.toJSONSchema(), "Stack").parse(FIRST_ANSWER_EXAMPLE);
    expect(meta.errors).toEqual([]);
    expect(meta.unresolved).toEqual([]);
    expect(meta.orphaned).toEqual([]);
    expect(root).not.toBeNull();
  });
});

describe("the panel example (Task 19 review: worked FilingCard, typed refs)", () => {
  it.each(["reporter", "broadcast"] as const)("%s: is shown in the panel prompt and parses with nothing unresolved or orphaned", (person) => {
    expect(promptFor("panel", person)).toContain(PANEL_EXAMPLE);
    expect(promptFor("panel", person)).toContain(PANEL_EXAMPLE_GIVEN);
    const lib = libraryForPrompt(person, "panel");
    // The model's part references the app's statements, so the two are read as the browser reads them: together.
    const { root, meta } = createParser(lib.toJSONSchema(), "Panel").parse(`${PANEL_EXAMPLE}\n${PANEL_EXAMPLE_GIVEN}`);
    expect(meta.errors).toEqual([]);
    expect(meta.unresolved).toEqual([]);
    expect(meta.orphaned).toEqual([]);
    expect(root).not.toBeNull();
  });

  it("the app's part is exactly what panelFigures writes for those filings, and the model's part writes no figure (decision 021)", () => {
    const records = [...cachedRecords().values()].filter((r) => (r.payload as { registrant?: { id: number } }).registrant?.id === 76855);
    const fig = panelFigures("registrant:76855", factRows(records));
    expect(fig?.text.replace(/root = Panel\(.*\n$/, "").trimEnd()).toBe(PANEL_EXAMPLE_GIVEN);
    expect(PANEL_EXAMPLE).not.toMatch(/StatTile|Bars\(/);
  });

  it("says a FilingCard takes the typed ref, never a bare uuid, and parts as {label, value} objects", () => {
    const prompt = promptFor("panel", "reporter");
    expect(prompt).toContain('FilingCard("lda:<filing_uuid>"');
    expect(prompt).toMatch(/never a bare uuid/);
    expect(prompt).toMatch(/\{label: "<label>", value: "<value>"\}/);
  });
});
