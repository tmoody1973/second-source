// Task 24b: a line's thickness follows the dollars its own filed record reports, in four steps, computed in code.
import { describe, expect, it } from "vitest";
import { lineWeight } from "@/lib/map/display";

describe("lineWeight", () => {
  it("steps: under $50,000 or no amount, $50,000, $250,000, $1,000,000", () => {
    expect([undefined, 0, 49_999, 50_000, 249_999, 250_000, 999_999, 1_000_000, 16_480_000].map(lineWeight)).toEqual([2, 2, 2, 3.5, 3.5, 5, 5, 6.5, 6.5]);
  });
});
