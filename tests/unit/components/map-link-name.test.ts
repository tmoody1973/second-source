// Quality review 10 (DESIGN.md: meaning never rests on visual style alone): a line's accessible name says whether it is one filed
// record (solid) or inferred and needing a check (dashed), so a screen reader tells the two apart without the stroke.
import { describe, expect, it } from "vitest";
import { linkName, type MapEdgeData } from "@/components/map/MapLinkEdge";
import type { LinkView } from "@/lib/map/display";

const data = (tier: LinkView["tier"], relationship = "hired"): MapEdgeData =>
  ({ link: { from: "registrant:1", to: "client:1", relationship, tier, recordRef: "lda:x" } as LinkView, fromLabel: "FIRM", toLabel: "CLIENT", dropped: false });

describe("linkName says solid or dashed", () => {
  it("a solid line is a filed record", () => expect(linkName(data("ground_truth"))).toBe("From FIRM to CLIENT, hired, filed record"));
  it("a dashed line is inferred and needs a check", () => expect(linkName(data("tentative"))).toBe("From FIRM to CLIENT, hired, inferred, needs a check"));
  it("a similar-name line keeps its own words, which already say it is not confirmed", () =>
    expect(linkName(data("tentative", "same_as"))).toBe("From FIRM to CLIENT, similar name, not confirmed to be one organization"));
});
