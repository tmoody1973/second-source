// Task 12, step 1: the measured first answer's `done` waited 14 to 19 s after the panel because the dropped-lead check read each
// of the request's 79 to 95 leads one after another. The reads go a few at a time (the pool is shared with every other request);
// the cards still come in the order given, and a read that fails fails the check: no lead is shown as dropped unread.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import type { LeadWithSteps } from "@/lib/leads/steps";

const reads = vi.hoisted(() => ({ inFlight: 0, most: 0, count: 0, statuses: new Map<string, string>(), delay: (() => 20) as (id: string) => number, fail: null as string | null }));
vi.mock("@/lib/leads/steps", () => ({
  leadWithSteps: async (_db: Db, id: string) => {
    reads.count += 1;
    reads.inFlight += 1;
    reads.most = Math.max(reads.most, reads.inFlight);
    await new Promise((r) => setTimeout(r, reads.delay(id)));
    reads.inFlight -= 1;
    if (id === reads.fail) throw new Error("read failed");
    const status = reads.statuses.get(id);
    if (!status) return null;
    return { lead: { id, patternId: "peer_anomaly", plainName: "x", headline: "A headline.", subjectNodeId: "client:1", evidenceRefs: [], row: {}, status, droppedBy: null }, steps: [] } as unknown as LeadWithSteps;
  },
}));

const { missingDroppedLeads } = await import("@/lib/ask/leads");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ROOT = 'panel = Panel("A bill", [t])\n';
const cardName = (x: string) => `dropped_lead_${x.replace(/-/g, "").slice(0, 12)}`;

beforeEach(() => {
  Object.assign(reads, { inFlight: 0, most: 0, count: 0, fail: null, delay: () => 20 });
  reads.statuses.clear();
});

describe("the dropped-lead check's reads", () => {
  it("reads at most 4 leads at once, more than one, and keeps the given order when later reads finish first", async () => {
    const ids = Array.from({ length: 30 }, (_, i) => id(i + 1));
    ids.forEach((x, i) => reads.statuses.set(x, i % 10 === 0 ? "dropped" : "open"));
    reads.delay = (x) => 31 - Number(x.slice(-12)); // the first lead is slowest: finishing order is not starting order
    const out = await missingDroppedLeads({} as Db, [ROOT], new Set(ids));
    expect(reads.most).toBeGreaterThan(1);
    expect(reads.most).toBeLessThanOrEqual(4);
    expect(out.slice(0, -1).map((t) => /^(\w+) =/.exec(t)?.[1])).toEqual([id(1), id(11), id(21)].map(cardName));
    expect(out.at(-1)).toBe(`panel = Panel("A bill", [t, ${[id(1), id(11), id(21)].map(cardName).join(", ")}])\n`);
  });

  it("one read that fails fails the whole check: no lead is shown as dropped when the reads were not all made", async () => {
    const ids = [id(1), id(2), id(3)];
    ids.forEach((x) => reads.statuses.set(x, "dropped"));
    reads.fail = id(2);
    await expect(missingDroppedLeads({} as Db, [ROOT], new Set(ids))).rejects.toThrow("read failed");
  });

  it("reads nothing when the panel has no root to list the cards in", async () => {
    expect(await missingDroppedLeads({} as Db, ['t = TextBlock("A sentence.")\n'], new Set([id(1)]))).toEqual([]);
    expect(reads.count).toBe(0);
  });
});
