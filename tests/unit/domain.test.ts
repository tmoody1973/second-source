import { describe, expect, it } from "vitest";
import { nodeId, parseNodeId, relationshipLabel, RELATIONSHIPS } from "@/lib/domain";

describe("node ids", () => {
  it("round-trips a bill id", () => {
    expect(nodeId("bill", "s4591-119")).toBe("bill:s4591-119");
    expect(parseNodeId(nodeId("bill", "s4591-119"))).toEqual({ kind: "bill", identifier: "s4591-119" });
  });
  it("rejects a bare name", () => {
    expect(parseNodeId("CHAMBER OF COMMERCE")).toBeNull();
    expect(parseNodeId("client:")).toBeNull();
    expect(parseNodeId("nope:123")).toBeNull();
  });
  it("refuses an empty identifier", () => {
    expect(() => nodeId("member", "")).toThrow();
  });
});

describe("relationshipLabel", () => {
  it("uses the record wording", () => {
    expect(relationshipLabel("lobbied_on")).toBe("lobbied on");
    expect(relationshipLabel("hired")).toBe("hired");
    expect(relationshipLabel("donated_to")).toBe("gave");
    expect(relationshipLabel("same_as")).toBe("confirmed same as");
  });
  it("never says for or against as a word", () => {
    for (const r of RELATIONSHIPS) {
      expect(relationshipLabel(r)).not.toMatch(/\b(for|against)\b/i);
    }
  });
});
