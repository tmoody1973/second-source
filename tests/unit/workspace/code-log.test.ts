// Task 24b, "Show the code": the browser keeps every statement that reached it, map and panel, in order of arrival.
import { describe, expect, it } from "vitest";
import { applyEvent, initialState, mapStreaming } from "@/lib/workspace/investigation";
import { startWork } from "@/lib/workspace/work-log";

describe("the code log", () => {
  it("keeps each statements event as it arrived, with its target; nothing else adds to it", () => {
    const s = [
      { type: "statements", target: "map", text: 'n1 = MapNode("client:1", "organization", "A", null, "tentative")\n' },
      { type: "link_dropped", from: "a", to: "b", recordRef: "lda:x", reason: "record_not_on_file" },
      { type: "statements", target: "panel", text: 'root = Panel("A", [])\n' },
    ].reduce((st, e) => applyEvent(st, e as Parameters<typeof applyEvent>[1]), initialState());
    expect(s.code).toEqual([
      { target: "map", text: 'n1 = MapNode("client:1", "organization", "A", null, "tentative")\n' },
      { target: "panel", text: 'root = Panel("A", [])\n' },
    ]);
  });

  it("starts empty", () => {
    expect(initialState().code).toEqual([]);
  });
});

describe("when the map counts as still drawing (task 24b, the end-of-stream re-rank)", () => {
  const running = { ...initialState(), pending: { tap: 1, panel: 0 }, work: { ...startWork("q"), mapStartMs: 1000 } };
  it("while a map stream is open and the first answer's panel has not started", () => {
    expect(mapStreaming(running)).toBe(true);
  });
  it("not once the first answer's panel starts: the map is drawn (the Working-on-it list says so) and ranks at once", () => {
    expect(mapStreaming({ ...running, work: { ...running.work, panelStartMs: 8000 } })).toBe(false);
  });
  it("a tap's stream, after the first answer finished, draws until it ends", () => {
    expect(mapStreaming({ ...running, work: { ...running.work, panelStartMs: 8000, phase: "done" } })).toBe(true);
    expect(mapStreaming({ ...running, pending: { tap: 0, panel: 0 } })).toBe(false);
  });
});
