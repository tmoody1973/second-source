import { describe, expect, it } from "vitest";
import { checkStream } from "@/lib/map/check-stream";
import type { StreamEvent } from "@/lib/stream/events";
import { replyErrors } from "@/lib/ask/validate";
import { stripProse } from "@/lib/map/prose";
import { STATEMENT_START } from "@/lib/map/statement-start";
import { chunked, lookupFromCache, NO_RECORDS, reply } from "./helpers";

const run = async (text: string, size = 7): Promise<StreamEvent[]> => {
  const out: StreamEvent[] = [];
  for await (const e of checkStream(chunked(text, size), { lookup: lookupFromCache, maxNewNodes: 12, existingNodeIds: new Set() })) out.push(e);
  return out;
};
const panelTexts = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" && e.target === "panel" ? [e.text] : []));
const baseline = async () => panelTexts(await run(reply(NO_RECORDS)));

describe("checkStream: prose is never a statement", () => {
  const prose = "Let me check the records.";
  it.each([
    ["narration before, with a blank line", `${prose}\n\n`],
    ["narration before, one newline", `${prose}\n`],
    ["two lines of narration", `${prose}\nI will look at the filings next.\n`],
  ])("%s: the statements still arrive and the prose never does", async (_n, lead) => {
    const es = await run(lead + reply(NO_RECORDS));
    expect(panelTexts(es)).toEqual(await baseline());
    expect(JSON.stringify(es)).not.toContain("check the records");
    expect(es.some((e) => e.type === "statement_dropped" && e.reason === "prose")).toBe(true);
  });

  it("narration between statements is dropped too", async () => {
    const lines = reply(NO_RECORDS).split("\n");
    const text = [lines[0], "Now the panel.", ...lines.slice(1)].join("\n");
    const es = await run(text);
    expect(panelTexts(es)).toEqual(await baseline());
    expect(es.filter((e) => e.type === "statement_dropped" && e.reason === "prose")).toHaveLength(1);
  });

  it("a comment is still not prose", async () => {
    const es = await run(`// a note\n${reply(NO_RECORDS)}`);
    expect(es.some((e) => e.type === "statement_dropped")).toBe(false);
  });
});

describe("checkStream: prose that would break the tokenizer", () => {
  const PROSE = ["I'll search the lobbying filings first.", "Here's the map.", 'He said "hello and then left', "Checking the (filings now", "It's [open"];
  const lines = reply(NO_RECORDS).split("\n");
  const spots: [string, (p: string) => string][] = [
    ["before", (p) => `${p}\n${lines.join("\n")}`],
    ["between", (p) => [lines[0], p, ...lines.slice(1)].join("\n")],
    ["after", (p) => `${lines.join("\n")}\n${p}\n`],
  ];
  const canon = async () => (await run(reply(NO_RECORDS), 1000)).filter((e) => e.type !== "statement_dropped");

  for (const p of PROSE) {
    for (const [where, build] of spots) {
      it(`${p} ${where} the statements: every real statement still arrives, at any chunk size`, async () => {
        const base = await canon();
        for (const size of [1, 2, 3, 5, 8, 13, 21, 34, 64]) {
          const es = await run(build(p), size);
          expect(es.filter((e) => e.type !== "statement_dropped")).toEqual(base);
          expect(es.filter((e) => e.type === "statement_dropped").every((e) => e.type === "statement_dropped" && e.reason === "prose")).toBe(true);
        }
      });
    }
  }

  it("a statement's own multi-line string and brackets pass untouched", async () => {
    const text = 'root = Stack([map, panel])\nmap = MapCanvas([], [])\npanel = Panel("P", [t])\nt = TextBlock("line one\nit\'s line two (open\nline three")\n';
    for (const size of [1, 4, 64]) expect(panelTexts(await run(text, size)).join("")).toContain("it's line two (open");
  });

  it("a reply with text but no accepted statement says so, instead of going silent", async () => {
    const es = await run("I'll look into that and get back to you.\n", 5);
    expect(es).toContainEqual({ type: "statement_dropped", name: "reply", reason: "no_statements" });
  });
  it("an empty reply says nothing here (the route reports it)", async () => {
    expect(await run("  \n", 5)).toEqual([]);
  });
});

describe("one statement start for every reader (N1)", () => {
  const FIXTURES = ["google_gemini-3.8-flash_effort-low_r1_3-deeper.phase1.txt", "google_gemini-3.8-flash_effort-low_tap-nodesOnly_r1.phase1.txt"];
  it.each(FIXTURES)("%s: no statement is dropped as prose, at any chunk size", async (f) => {
    const text = reply(f);
    for (const size of [1, 7, 64, 100000]) {
      expect((await run(text, size)).filter((e) => e.type === "statement_dropped" && e.reason === "prose")).toEqual([]);
    }
    expect(stripProse(text)).toBe(text);
  });
  it.each(FIXTURES)("%s: lang-core reports the same errors raw and stripped", (f) => {
    const text = reply(f);
    expect(replyErrors("first_answer", "reporter", stripProse(text))).toEqual(replyErrors("first_answer", "reporter", text));
  });
  it("data statements (array, string, number, object, $state) are statements, not prose", () => {
    for (const s of ['items = [a, b]', 'title = "Hasbro"', "n = 42", "o = {a: 1}", '$selected = "x"']) expect(STATEMENT_START.test(s)).toBe(true);
    for (const s of ["a == b", "Note this = that? no", "I'll go"]) expect(STATEMENT_START.test(s)).toBe(false);
  });
});

describe("a ?/: line is a continuation only when it is one (N2)", () => {
  const head = "root = Stack([map, panel])\nmap = MapCanvas([], [])\n";
  const tail = 'panel = Panel("P", [t])\nt = TextBlock("one")\n';
  it.each(["? What's next, I wonder.", ": here's a note (open", '? he said "hi'])("%s after a complete statement is prose and every statement is kept", async (line) => {
    for (const size of [1, 5, 64]) {
      const es = await run(head + tail.split("\n")[0] + "\n" + line + "\n" + tail.split("\n")[1] + "\n", size);
      expect(es.filter((e) => e.type === "statement_dropped").map((e) => e.type === "statement_dropped" && e.reason)).toEqual(["prose"]);
      expect(panelTexts(es).join("")).toContain('t = TextBlock("one")');
    }
  });
  it("a real multi-line ternary continuation still passes", () => {
    const text = "x = cond\n  ? a\n  : b\n";
    expect(stripProse(text)).toBe(text);
  });
});
