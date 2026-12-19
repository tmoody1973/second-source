// Task 12, steps 2 and 3: the agent's lobbying search runs in the agent's own process, where lda.gov's waits are heard. Its
// executor sends what it can say while it runs (the filings read so far, a wait lda.gov asked for) as eve call.progress
// snapshots; the last yield is the tool's result, the only thing the model sees.
import { describe, expect, it } from "vitest";
import { withProgress, type SearchProgress } from "@/lib/agent/progress";

const drain = async <T>(g: AsyncGenerator<T>): Promise<T[]> => {
  const out: T[] = [];
  for await (const x of g) out.push(x);
  return out;
};

describe("withProgress", () => {
  it("each report is a whole snapshot (eve keeps the last), and the result comes last", async () => {
    const out = await drain(
      withProgress(async (report) => {
        report({ wait: { asked: true, waitSec: 38 } });
        await new Promise((r) => setTimeout(r, 5));
        report({ read: 75 });
        await new Promise((r) => setTimeout(r, 5));
        return { status: "ok" as const, records: [] };
      }),
    );
    expect(out).toEqual([
      { status: "progress", wait: { asked: true, waitSec: 38 } },
      { status: "progress", wait: { asked: true, waitSec: 38 }, read: 75 },
      { status: "ok", records: [] },
    ]);
  });

  it("a run that reports nothing yields its result alone; a failed run throws", async () => {
    expect(await drain(withProgress(async () => ({ status: "none" as const })))).toEqual([{ status: "none" }]);
    await expect(drain(withProgress(async () => { throw new Error("down"); }))).rejects.toThrow("down");
  });

  it("reports that come together send the latest snapshot once", async () => {
    const out = await drain(
      withProgress(async (report) => {
        report({ read: 25 });
        report({ read: 50 });
        await new Promise((r) => setTimeout(r, 5));
        return "done";
      }),
    );
    expect(out).toEqual([{ status: "progress", read: 50 } satisfies SearchProgress, "done"]);
  });
});

describe("the agent's search_lobbying while it runs", () => {
  it("a wait lda.gov asks for in the agent's process, and each count the search reports, go out before the result; it stops listening after", async () => {
    const { searchWithProgress } = await import("@/lib/agent/progress");
    const heard = new Set<(sec: number, asked: boolean) => void>();
    const listen = (fn: (sec: number, asked: boolean) => void) => (heard.add(fn), () => void heard.delete(fn));
    const search = async (_q: unknown, d: { onRead?: (rows: readonly unknown[]) => void }) => {
      for (const fn of heard) fn(38, true);
      await new Promise((r) => setTimeout(r, 5));
      d.onRead?.(Array.from({ length: 75 }));
      await new Promise((r) => setTimeout(r, 5));
      return { status: "none" as const };
    };
    const out = await drain(searchWithProgress({ filing_specific_lobbying_issues: "S. 1367" }, {} as never, { listen, search: search as never }));
    expect(out).toEqual([
      { status: "progress", wait: { asked: true, waitSec: 38 } },
      { status: "progress", wait: { asked: true, waitSec: 38 }, read: 75 },
      { status: "none" },
    ]);
    expect(heard.size).toBe(0);
  });

  it("a limit with no number is sent with no number", async () => {
    const { searchWithProgress } = await import("@/lib/agent/progress");
    const listen = (fn: (sec: number, asked: boolean) => void) => (setTimeout(() => fn(5, false), 0), () => undefined);
    const search = async () => (await new Promise((r) => setTimeout(r, 10)), { status: "none" as const });
    expect((await drain(searchWithProgress({}, {} as never, { listen, search: search as never })))[0]).toEqual({ status: "progress", wait: { asked: false } });
  });
});
