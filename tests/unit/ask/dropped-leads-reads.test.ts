// Task 12, step 1: the measured first answer's `done` waited 14 to 19 s after the panel because the dropped-lead check read each
// of the request's 79 to 95 leads one after another. The reads go side by side; the cards still come in the order given.
import { describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import type { LeadWithSteps } from "@/lib/leads/steps";

const reads = vi.hoisted(() => ({ inFlight: 0, most: 0, statuses: new Map<string, string>() }));
vi.mock("@/lib/leads/steps", () => ({
  leadWithSteps: async (_db: Db, id: string) => {
    reads.inFlight += 1;
    reads.most = Math.max(reads.most, reads.inFlight);
    await new Promise((r) => setTimeout(r, 20));
    reads.inFlight -= 1;
    const status = reads.statuses.get(id);
    if (!status) return null;
    return { lead: { id, patternId: "peer_anomaly", plainName: "x", headline: "A headline.", subjectNodeId: "client:1", evidenceRefs: [], row: {}, status, droppedBy: null }, steps: [] } as unknown as LeadWithSteps;
  },
}));

const { missingDroppedLeads } = await import("@/lib/ask/leads");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("the dropped-lead check's reads", () => {
  it("reads the request's leads side by side, not one after another, and keeps the given order", async () => {
    const ids = Array.from({ length: 30 }, (_, i) => id(i + 1));
    ids.forEach((x, i) => reads.statuses.set(x, i % 10 === 0 ? "dropped" : "open"));
    const out = await missingDroppedLeads({} as Db, ['panel = Panel("A bill", [t])\n'], new Set(ids));
    expect(reads.most).toBeGreaterThan(1);
    const names = out.slice(0, -1).map((t) => /^(\w+) =/.exec(t)?.[1]);
    expect(names).toEqual([id(1), id(11), id(21)].map((x) => `dropped_lead_${x.replace(/-/g, "").slice(0, 12)}`));
  });

  it("reads nothing when the panel has no root to list the cards in", async () => {
    reads.most = 0;
    expect(await missingDroppedLeads({} as Db, ['t = TextBlock("A sentence.")\n'], new Set([id(1)]))).toEqual([]);
    expect(reads.most).toBe(0);
  });
});
