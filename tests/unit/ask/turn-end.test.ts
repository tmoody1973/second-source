// Task 12: the end of an ask turn. The log line carries numbers only, and a failed write never stops the next one.
import { describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import type { SpendMeter } from "@/lib/limits/meter";

const order = vi.hoisted((): string[] => []);
vi.mock("@/lib/ask/persist", () => ({ persistMap: async () => void order.push("persist_map") }));
vi.mock("@/lib/leads/hunts", () => ({ recordLeadHunts: async () => void order.push("record_hunts") }));
vi.mock("@/lib/agent/lead-tools", () => ({ leadIdsFor: async () => new Set(["l1"]) }));

const { saveTurn, stopwatch } = await import("@/lib/ask/turn-end");

describe("the end of an ask turn", () => {
  it("the stopwatch says each lap's milliseconds, and nothing else", () => {
    let t = 0;
    const w = stopwatch(() => t);
    t = 12.4;
    w.lap("settle");
    t = 40;
    w.lap("persist_map");
    expect(w.line()).toBe("settle=12 persist_map=28");
  });

  it("settles, then saves the map and the hunts, even when settling fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const meter = { settle: async () => { order.push("settle"); throw new Error("down"); } } as unknown as SpendMeter;
    const watch = stopwatch();
    await saveTurn({ db: {} as Db, meter, settle: { refundable: false, aborted: false }, investigationId: "i", nodes: [], links: [], hunts: { hunted: new Map([["c1", ["u1"]]]), perCall: new Map() }, watch });
    expect(order).toEqual(["settle", "persist_map", "record_hunts"]);
    expect(watch.line()).toMatch(/^settle=\d+ persist_map=\d+ record_hunts=\d+$/);
  });
});
