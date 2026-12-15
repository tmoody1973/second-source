import { describe, expect, it } from "vitest";
import { displayTier, isSolid } from "@/lib/map/display";
import { recordUrl } from "@/lib/map/record-url";
import { ldaPrintUrl } from "@/lib/hunts/common";

const node = { id: "client:70592", tier: "tentative" } as const;

describe("displayTier (ruling 2)", () => {
  it("is solid when a ground_truth link touches the node", () => {
    expect(displayTier(node, [{ from: "registrant:76855", to: "client:70592", tier: "ground_truth" }])).toBe("ground_truth");
  });
  it("stays tentative when no ground_truth link touches it", () => {
    expect(displayTier(node, [{ from: "registrant:76855", to: "client:70592", tier: "tentative" }, { from: "a", to: "b", tier: "ground_truth" }])).toBe("tentative");
  });
  it("keeps a node's own ground_truth", () => {
    expect(displayTier({ id: "x", tier: "ground_truth" }, [])).toBe("ground_truth");
  });
  it("only ground_truth is solid", () => {
    expect(["ground_truth", "corroborated", "tentative", "lead"].map((t) => isSolid(t as never))).toEqual([true, false, false, false]);
  });
});

describe("recordUrl (ruling 4)", () => {
  it("opens an LDA filing on its print page", () => {
    expect(recordUrl("lda:0200656a-c22b-464c-a506-6fe1932e4dde")).toBe(ldaPrintUrl("0200656a-c22b-464c-a506-6fe1932e4dde"));
  });
  it("has no address for other sources", () => {
    for (const r of ["fec:C00000001", "congress:x", "senate:y", "lda:"]) expect(recordUrl(r)).toBeNull();
  });
});
