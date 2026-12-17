// Task 24b, "Show the code": the browser keeps every statement that reached it, map and panel, in order of arrival.
import { describe, expect, it } from "vitest";
import { applyEvent, initialState } from "@/lib/workspace/investigation";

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
