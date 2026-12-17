// Task 29: run_hunts took 7.0 s live because each lead's checks waited for the lead before it (about 15 database round trips a
// lead, 12 leads). Leads are independent rows, so their checks run side by side; each lead's own checks stay in order.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import type { LdaFiling } from "@/lib/sources/lda";
import { searchLobbying, type ToolDeps } from "@/lib/agent/tools";
import { cachedRecords } from "../map/helpers";

const started: string[] = [];
let release: () => void = () => undefined;
let gate = Promise.resolve();

vi.mock("@/lib/leads/steps", async (orig) => {
  const real = await orig<typeof import("@/lib/leads/steps")>();
  return {
    ...real,
    runLeadChecks: async (...args: Parameters<typeof real.runLeadChecks>) => {
      started.push(args[2].id);
      await gate;
      return real.runLeadChecks(...args);
    },
  };
});

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
  started.length = 0;
  gate = new Promise<void>((r) => (release = r));
}, 60_000);

const at = "2026-12-15T00:00:00.000Z";
const deps = (fs: LdaFiling[]): ToolDeps => ({
  db,
  now: () => at,
  sources: {
    searchFilings: async () => ({ status: "ok", rows: fs, fetchedAt: at }),
    getFiling: async () => ({ status: "none", fetchedAt: at }),
    getBill: async () => ({ status: "none", fetchedAt: at }),
    getReceipts: async () => ({ status: "none", fetchedAt: at }),
  },
});

describe("run_hunts runs each lead's checks side by side", () => {
  it("starts every returned lead's checks before any of them finishes, and keeps the leads in order", async () => {
    const { runHuntsTool } = await import("@/lib/agent/lead-tools");
    const fs = [...cachedRecords().values()].map((r) => r.payload as LdaFiling);
    await searchLobbying({ filing_year: 2026 }, deps(fs));
    const pending = runHuntsTool(db, fs.map((f) => f.filing_uuid));
    // More than one lead waits at the gate at once: they do not run one after another.
    await vi.waitFor(() => expect(started.length).toBeGreaterThan(1), { timeout: 3000 });
    release();
    const r = await pending;
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.leads.map((l) => l.lead.id)).toEqual(started);
  });
});
