// Fix round 4: each statement is read on its own. A head line closes the statement before it, so a broken statement can only
// break itself, and a `Name = …` line whose right-hand side is not an expression is prose. Cases from the round-3 re-review
// probes (r17b, r17c p3, r17d p4).
import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkStream } from "@/lib/map/check-stream";
import { stripProse } from "@/lib/map/prose";
import { replyErrors, touchesPanel } from "@/lib/ask/validate";
import type { StreamEvent } from "@/lib/stream/events";
import { chunked, lookupFromCache, reply } from "./helpers";

const run = async (text: string, size = 7): Promise<StreamEvent[]> => {
  const out: StreamEvent[] = [];
  for await (const e of checkStream(chunked(text, size), { lookup: lookupFromCache, maxNewNodes: 12, existingNodeIds: new Set() })) out.push(e);
  return out;
};
const panel = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" && e.target === "panel" ? [e.text] : [])).join("");
const drops = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statement_dropped" ? [`${e.reason}(${e.name})`] : []));
const errorIds = (text: string) => replyErrors("first_answer", "reporter", stripProse(text)).map((e) => e.statementId ?? "");

const HEAD = "root = Stack([map, panel])\nmap = MapCanvas([], [])\n";
const TAIL = 'panel = Panel("P", [t, u])\nt = TextBlock("one")\nu = TextBlock("two")\n';
const KEPT = ['panel = Panel("P", [t, u])', 't = TextBlock("one")', 'u = TextBlock("two")'];

describe("a `Name = …` line that is not an expression is prose (P1–P4, P6, P7)", () => {
  it.each([
    ["P1", "Result = the firm lobbied for the bill."],
    ["P2", "Total = $1.2M across 14 filings"],
    ["P3", "Summary = Hasbro's lobbying grew"],
    ["P4", "Note = this one (see below"],
    ["P6", "x => the next step"],
    ["number then words", "Total = 14 filings across 3 firms"],
  ])("%s: %s is dropped as prose and every statement after it is kept", async (_n, line) => {
    const text = HEAD + `${line}\n` + TAIL;
    const es = await run(text);
    expect(drops(es)).toEqual(["prose(prose)"]);
    for (const s of KEPT) expect(panel(es)).toContain(s);
    expect(panel(es)).not.toContain(line);
    expect(stripProse(text)).toBe(HEAD + TAIL);
    expect(errorIds(text)).toEqual([]);
  });

  it("P7: the same prose after the last statement is dropped as prose, not as a malformed statement", async () => {
    const es = await run(HEAD + TAIL + "Result = the firm's filings.\n");
    expect(drops(es)).toEqual(["prose(prose)"]);
    for (const s of KEPT) expect(panel(es)).toContain(s);
  });

  it("allowed starts stay statements: call, list, object, strings, number, $ref, literals, a reference, a reference in an expression", () => {
    const lines = ['a = TextBlock("x")', "b = [t]", "c = {k: 1}", 'd = "x"', "e = 'x'", "f = 42", "g = -1.5", "h = $flag", "i = true", "j = null", "k = items", "l = $flag ? t : u", "m = items[0] // first"];
    const text = lines.map((l) => `${l}\n`).join("");
    expect(stripProse(text)).toBe(text);
  });
});

describe("a broken statement breaks only itself and counts for repair", () => {
  const cases: [string, string, string][] = [
    ["an open paren in a call", 'Note = TextBlock("x", (see below\n', "Note"],
    ["an apostrophe that opens a string", "Summary = TextBlock(Hasbro's lobbying grew)\n", "Summary"],
    ["a string never closed (r17c d2)", 't0 = TextBlock("never closed)\n', "t0"],
    ["an unclosed list", "items = [t, u\n", "items"],
    ["a spaced call left open", "Note = See (below\n", "Note"],
  ];
  it.each(cases)("%s: dropped by name, the rest kept, and lang-core says so", async (_n, line, name) => {
    const text = HEAD + line + TAIL;
    const es = await run(text);
    expect(drops(es)).toEqual([`malformed(${name})`]);
    for (const s of KEPT) expect(panel(es)).toContain(s);
    const errs = replyErrors("first_answer", "reporter", stripProse(text));
    expect(errs.map((e) => e.statementId)).toContain(name);
    expect(touchesPanel(errs)).toBe(true);
    expect(touchesPanel(replyErrors("first_answer", "reporter", text))).toBe(true);
  });

  it("a broken panel head (r17c e) is dropped and the statements after it still arrive", async () => {
    const text = HEAD + 'panel = Panel("P", [t, u]\nt = TextBlock("one")\nu = TextBlock("two")\n';
    const es = await run(text);
    expect(drops(es)).toEqual(["malformed(panel)"]);
    expect(panel(es)).toContain('t = TextBlock("one")');
    expect(panel(es)).toContain('u = TextBlock("two")');
    expect(touchesPanel(replyErrors("first_answer", "reporter", text))).toBe(true);
  });

  it("prose inside an open list (r17c a) breaks that statement only", async () => {
    const text = HEAD + "panel = Panel(\"P\", [\n  t1,\nI'll add the second one.\n  t2\n])\nt1 = TextBlock(\"one\")\nt2 = TextBlock(\"two\")\n";
    const es = await run(text);
    expect(drops(es)).toEqual(["malformed(panel)"]);
    expect(panel(es)).toContain('t1 = TextBlock("one")');
    expect(panel(es)).toContain('t2 = TextBlock("two")');
  });

  it("a broken map statement is dropped without asking for a repair (the map is checkStream's)", async () => {
    const text = HEAD + 'n = MapNode("client:1", "organization\n' + TAIL;
    const es = await run(text);
    expect(drops(es)).toEqual(["malformed(n)"]);
    for (const s of KEPT) expect(panel(es)).toContain(s);
    const errs = replyErrors("first_answer", "reporter", text);
    expect(errs.map((e) => [e.statementId, e.component])).toContainEqual(["n", "MapNode"]);
    expect(touchesPanel(errs)).toBe(false);
  });

  it("a broken MapLink is reported as a dropped link", async () => {
    const es = await run(HEAD + 'l = MapLink("client:1", "registrant:2", "hired\n' + TAIL);
    expect(es).toContainEqual({ type: "link_dropped", from: "", to: "", recordRef: "", reason: "malformed" });
    for (const s of KEPT) expect(panel(es)).toContain(s);
  });
});

describe("multi-line statements that are well formed stay whole", () => {
  it("a string argument spanning lines, with prose-looking text in it (r17c b)", async () => {
    const text = HEAD + "panel = Panel(\"P\", [t])\nt = TextBlock(\"line one\nI'll be fine\nend\")\n";
    const es = await run(text);
    expect(drops(es)).toEqual([]);
    expect(panel(es)).toContain("I'll be fine");
  });
  it("an indented head-shaped line inside an open string is part of that string (r17c i)", async () => {
    const text = HEAD + 'panel = Panel("P", [t])\nt = TextBlock("a\n  x = Foo(not real)\nb")\n';
    const es = await run(text);
    expect(drops(es)).toEqual([]);
    expect(panel(es)).toContain("x = Foo(not real)");
  });
  it("a list spanning lines", async () => {
    const text = HEAD + 'panel = Panel("P", [\n  t,\n  u\n])\nt = TextBlock("one")\nu = TextBlock("two")\n';
    expect(drops(await run(text))).toEqual([]);
    expect(stripProse(text)).toBe(text);
  });
  it("a head at the start of a line closes an open string: the prompt puts each statement on its own line", async () => {
    const es = await run(HEAD + 'panel = Panel("P", [t, u])\nt = TextBlock("a\nu = TextBlock("two")\n');
    expect(drops(es)).toEqual(["malformed(t)"]);
    expect(panel(es)).toContain('u = TextBlock("two")');
  });
});

describe("isolation never depends on chunk size", { timeout: 30_000 }, () => { // 65 runs per case; more on a loaded machine
  const TEXTS = [
    HEAD + "Note = this one (see below\n" + TAIL,
    HEAD + "Summary = Hasbro's lobbying grew\n" + TAIL,
    HEAD + 'Note = TextBlock("x", (see below\n' + TAIL,
    HEAD + 'panel = Panel("P", [t, u]\nI\'ll fix that.\nt = TextBlock("one")\nu = TextBlock("two")\n',
    HEAD + 'panel = Panel("P", [t, u])\nt = $flag\n  ? TextBlock("a",\n      "b")\n  : TextBlock("c")\nu = TextBlock("two")\n',
    HEAD + 'panel = Panel("P", [t, u])\nt = $flag\n  ? TextBlock("a\nb")\n  : TextBlock("c")\nu = TextBlock("two")\n',
    HEAD + 'panel = Panel("P", [t, u])\nt = $flag\n  ? TextBlock("a")\n  : TextBlock("c")\nu = TextBlock("two")\n',
  ];
  it.each(TEXTS.map((t, i) => [i, t] as const))("case %i: identical events at every chunk size 1..64", async (_i, text) => {
    const whole = JSON.stringify(await run(text, 100_000));
    for (let size = 1; size <= 64; size++) expect(JSON.stringify(await run(text, size)), `chunk ${size}`).toBe(whole);
  });
});

describe("every recorded fixture is untouched", () => {
  const FIXTURES = readdirSync("tests/fixtures/replies").filter((f) => f.endsWith(".txt"));
  it.each(FIXTURES)("%s: nothing is prose, nothing is broken, and lang-core reads it the same", async (f) => {
    const text = reply(f);
    expect(stripProse(text)).toBe(text);
    const es = await run(text, 100_000);
    expect(drops(es).filter((d) => d.startsWith("prose") || d.startsWith("malformed"))).toEqual([]);
    expect(replyErrors("first_answer", "reporter", text)).toEqual(replyErrors("first_answer", "reporter", stripProse(text)));
  });
});

describe("property: a malformed line costs at most itself", () => {
  // Panic-mode recovery with the head line as the synchronization point: whatever one bad line is and wherever it lands between
  // statements, every statement of the base reply is still accepted exactly as without it, and the bad line is at most one drop.
  const BAD = [
    "Result = the firm lobbied for the bill.", "Total = $1.2M across 14 filings", "Summary = Hasbro's lobbying grew",
    "Note = this one (see below", "x => the next step", "I'll search the filings first.", "? What's next, I wonder.",
    ": here's a note (open", 'He said "hello and then left', "It's [open", 'Note = TextBlock("x", (see below',
    "Summary = TextBlock(Hasbro's lobbying grew)", 't0 = TextBlock("never closed)', "items = [t, u", "Note = See (below",
    'n0 = MapNode("client:1", "organization', 'l0 = MapLink("client:1", "registrant:2", "hired',
  ];
  const accepted = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" ? [`${e.target}:${e.text}`] : []));
  const bases = [HEAD + TAIL, reply("anthropic_claude-sonnet-5.5_effort-low_r1_5-no-records.phase1.txt")];
  it("for every bad line at every statement boundary of each base reply, at chunk sizes 1 and 7", { timeout: 60_000 }, async () => {
    for (const base of bases) {
      const lines = base.replace(/\n$/, "").split("\n");
      const want = accepted(await run(base, 100_000));
      for (const bad of BAD) {
        for (let at = 0; at <= lines.length; at++) {
          const text = `${[...lines.slice(0, at), bad, ...lines.slice(at)].join("\n")}\n`;
          for (const size of [1, 7]) {
            const es = await run(text, size);
            const label = `${JSON.stringify(bad)} at line ${at}, chunk ${size}`;
            expect(accepted(es), label).toEqual(want);
            expect(es.filter((e) => e.type === "statement_dropped" || e.type === "link_dropped").length, label).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });
});
