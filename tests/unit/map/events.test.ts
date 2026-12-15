import { describe, expect, it } from "vitest";
import { decodeEvents, encodeEvent, type StreamEvent } from "@/lib/stream/events";

describe("stream events", () => {
  const a: StreamEvent = { type: "statements", target: "map", text: 'n1 = MapNode("client:1", "organization", "A")\n' };
  const b: StreamEvent = { type: "link_dropped", from: "client:1", to: "bill:s1-119", recordRef: "lda:x", reason: "record_not_on_file" };

  it("encodes one JSON line", () => {
    const line = encodeEvent(a);
    expect(line.endsWith("\n")).toBe(true);
    expect(line.slice(0, -1)).not.toContain("\n");
    expect(JSON.parse(line)).toEqual(a);
  });

  it("returns an event once when a chunk boundary falls inside its JSON line", () => {
    const wire = encodeEvent(a) + encodeEvent(b);
    const cut = encodeEvent(a).length + 10;
    const first = decodeEvents(wire.slice(0, cut), "");
    expect(first.events).toEqual([a]);
    const second = decodeEvents(wire.slice(cut), first.carry);
    expect(second.events).toEqual([b]);
    expect(second.carry).toBe("");
  });

  it("decodes at every split point exactly once", () => {
    const wire = encodeEvent(a) + encodeEvent(b) + encodeEvent({ type: "done" });
    for (let i = 0; i <= wire.length; i++) {
      const x = decodeEvents(wire.slice(0, i), "");
      const y = decodeEvents(wire.slice(i), x.carry);
      expect([...x.events, ...y.events]).toEqual([a, b, { type: "done" }]);
    }
  });

  it("carries a cut-off reply and a dropped panel item with its component", () => {
    const cut: StreamEvent = { type: "reply_cut_off", reason: "length" };
    const dropped: StreamEvent = { type: "statement_dropped", name: "t1", reason: "invalid_props", component: "StatTile" };
    const x = decodeEvents(encodeEvent(cut) + encodeEvent(dropped), "");
    expect(x.events).toEqual([cut, dropped]);
  });
});
