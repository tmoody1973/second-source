// Quality review 3: a read that runs past its caller's wait keeps filling the cache. In a JSON route the platform may freeze the
// function once the response is sent, so the read is handed to Next's after() (lib/http/keep-alive.ts). Outside a request (tests,
// scripts, the eve agent's own process) there is no request to outlive, and it is simply left running.
import { describe, expect, it, vi } from "vitest";

const calls: (() => unknown)[] = [];
let scope = true;
vi.mock("next/server", () => ({
  after: (task: () => unknown) => {
    if (!scope) throw new Error("`after` was called outside a request scope.");
    calls.push(task);
  },
}));

const { keepAlive } = await import("@/lib/http/keep-alive");
const { billStages } = await import("@/lib/bill/load");

describe("keepAlive", () => {
  it("hands the read to after(), and a read that fails there is caught, not thrown", async () => {
    calls.length = 0;
    keepAlive(Promise.reject(new Error("lda.gov went away")));
    expect(calls).toHaveLength(1);
    await expect(calls[0]!()).resolves.toBeUndefined();
  });

  it("outside a request scope it does not throw", () => {
    scope = false;
    try {
      expect(() => keepAlive(Promise.resolve(1))).not.toThrow();
    } finally {
      scope = true;
    }
  });

  it("the bill card's record read past its wait is kept alive after the response", async () => {
    calls.length = 0;
    // A database that never answers: every read hangs, so the card's own wait runs out first.
    const hang: unknown = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? () => {} : hang), apply: () => hang });
    const s = billStages({ db: hang as never, sources: {} as never }, { timeoutMs: 10, countMs: 20 })("bill:s1367-119");
    expect(await s?.bill).toEqual({ status: "could_not_check" });
    expect(calls.length).toBeGreaterThanOrEqual(1);
  });
});
