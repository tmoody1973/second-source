import { describe, expect, it } from "vitest";
import { completeStatements, mapComponentsIn, parseStatement, splitByRoot } from "@/lib/map/statements";
import { REPORTER, reply } from "./helpers";

describe("completeStatements", () => {
  it("holds back a line that has not ended, and a line cut inside a string", () => {
    expect(completeStatements('a = MapNode("client:1", "organization", "A")')).toEqual({
      complete: [],
      rest: 'a = MapNode("client:1", "organization", "A")',
    });
    const cut = completeStatements('a = MapNode("client:1", "organization", "A")\nb = MapNode("client:2", "organi');
    expect(cut.complete).toEqual(['a = MapNode("client:1", "organization", "A")']);
    expect(cut.rest).toBe('b = MapNode("client:2", "organi');
  });

  it("does not split on brackets, commas or newlines inside strings", () => {
    const s = 'a = MapNode("client:1", "organization", "DLA, (US) [x]")\n';
    expect(completeStatements(s).complete).toEqual([s.trim()]);
    expect(completeStatements('a = TextBlock("one\ntwo")\nb = X(1)\n').complete).toEqual(['a = TextBlock("one\ntwo")', "b = X(1)"]);
  });

  it("returns each full line of the reporter reply once, and keeps nothing at the end", () => {
    const text = reply(REPORTER);
    const { complete, rest } = completeStatements(`${text}\n`);
    expect(rest).toBe("");
    expect(complete.length).toBe(text.split("\n").filter((l) => l.trim() !== "").length);
  });
});

describe("parseStatement", () => {
  it("splits a call into name, component and top-level arguments", () => {
    const p = parseStatement('l1 = MapLink("a:1", "b:2", "hired", "lda:u", "tentative", null, null, "2026-01-15")');
    expect(p?.name).toBe("l1");
    expect(p?.component).toBe("MapLink");
    expect(p?.args).toHaveLength(8);
    expect(p?.args[4]).toBe('"tentative"');
  });
  it("returns null for text that is not a call", () => {
    expect(parseStatement("nodes = [a, b]")).toBeNull();
  });
});

describe("splitByRoot", () => {
  it("sends map statements to the map and panel statements to the panel, and drops the stack root", () => {
    const { complete } = completeStatements(`${reply(REPORTER)}\n`);
    const { map, panel } = splitByRoot(complete);
    expect(map.every((s) => /= Map(Canvas|Node|Link)\(/.test(s))).toBe(true);
    expect(map.filter((s) => s.includes("MapNode(")).length).toBe(12);
    expect(panel.some((s) => s.startsWith("panel = Panel("))).toBe(true);
    expect([...map, ...panel].some((s) => s.startsWith("root = Stack("))).toBe(false);
  });
});

describe("mapComponentsIn (lang-core decides what is a map statement)", () => {
  it("finds map components however the call is spelled, and anywhere in the statement", () => {
    expect([...mapComponentsIn('l = MapLink\u0000("a", "b")')]).toEqual(["MapLink"]);
    expect([...mapComponentsIn('n = MapNode\u200b("a")')]).toEqual(["MapNode"]);
    expect([...mapComponentsIn('p = Panel("x", [MapLink ("a")])')]).toEqual(["MapLink"]);
    expect([...mapComponentsIn('t = TextBlock("MapLink(")')]).toEqual([]);
    expect([...mapComponentsIn("nodes = [a, b]")]).toEqual([]);
  });
});
