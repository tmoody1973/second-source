// The web footer shows only costs a service returned, and never a partial sum as the total (review, minor).
import { describe, expect, it } from "vitest";
import { capturedAt, readFooter, searchFooter } from "@/components/web/footer";

const tf = { tool: "TinyFish" as const, viaMonid: true, ms: 14729, ok: false };
const fc = { tool: "Firecrawl" as const, viaMonid: true, ms: 3000, ok: true };

describe("web footer costs", () => {
  it("all costs returned: their total", () => {
    expect(readFooter([{ ...tf, costUsd: 0 }, { ...fc, costUsd: 0.001 }], 17800, true)).toBe(
      "Read with TinyFish via Monid (could not read it), then Firecrawl via Monid · 17.8 s · $0.001 · compared in code, no model",
    );
  });

  it("one run returned no cost: the known part is not shown as the total", () => {
    expect(readFooter([{ ...tf, costUsd: 0 }, { ...fc, costUsd: null }], 17800, true)).toBe(
      "Read with TinyFish via Monid (could not read it), then Firecrawl via Monid · 17.8 s · $0 plus Firecrawl, cost not returned · compared in code, no model",
    );
  });

  it("no cost returned at all: no price", () => {
    expect(searchFooter({ tool: "Exa", viaMonid: false, ms: 2100, costUsd: null, ok: true })).toBe("Searched with Exa · 2.1 s");
  });

  it("a saved search's capture time carries its date, never the time alone, in Eastern time like the Saved label (Task 28)", () => {
    expect(capturedAt("2026-12-17T21:04:33.000Z")).toBe("Dec 17, 2026 at 4:04 p.m. Eastern");
    // 02:40 UTC on Dec 18 is still Dec 17 in Washington: the same day the shared link's "Saved Dec 17, 2026" label shows.
    expect(capturedAt("2026-12-18T02:40:00.000Z")).toBe("Dec 17, 2026 at 9:40 p.m. Eastern");
    expect(capturedAt("2026-07-01T16:00:00.000Z")).toBe("Jul 1, 2026 at 12:00 p.m. Eastern");
  });
});
