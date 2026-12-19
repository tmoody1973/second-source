// A tool's run as an eve generator executor (Task 12): what the run reports while it works goes out as call.progress snapshots
// (eve: tools/_parts/tools/labels-streaming-deferral-ctx-to.mdx, "Stream preliminary tool results"), and its result is the last
// yield, the only one the model sees. Each snapshot is whole, since eve keeps the last one for a call and may skip some.
import { onWait, type WaitListener } from "@/lib/sources/http";
import type { LdaFilingQuery } from "@/lib/sources/lda";
import { searchAndHunt } from "./lead-tools";
import type { ToolDeps } from "./tools";

/** What the lobbying search can say while it runs: how many filings it has read so far that its finished list would count (the
 *  bill's own, within the question's filters), and the last wait lda.gov asked for. */
export type SearchProgress = { status: "progress"; read?: number; wait?: { asked: true; waitSec: number } | { asked: false } };
export type Report = (p: Omit<SearchProgress, "status">) => void;

export async function* withProgress<T>(run: (report: Report) => Promise<T>): AsyncGenerator<SearchProgress | T> {
  let snapshot: SearchProgress = { status: "progress" };
  let queued: SearchProgress | null = null; // the latest snapshot not yet sent
  let wake: (() => void) | null = null;
  let settled = false;
  const result = run((p) => {
    snapshot = { ...snapshot, ...p };
    queued = snapshot;
    wake?.();
  }).finally(() => {
    settled = true;
    wake?.();
  });
  result.catch(() => undefined); // its failure is thrown by the last `await result`, not reported as unhandled
  while (!settled) {
    if (queued !== null) {
      const next: SearchProgress = queued;
      queued = null;
      yield next;
      continue;
    }
    await new Promise<void>((r) => (wake = r));
    wake = null;
  }
  yield await result;
}

type SearchOpts = { listen?: (fn: WaitListener) => () => void; search?: typeof searchAndHunt };

/**
 * search_lobbying for the agent, run where its lda.gov requests are made (the agent's process holds its own lda.gov gate, which
 * the app's never hears): each wait lda.gov asks for and each count of the bill's filings read so far is a snapshot.
 */
export function searchWithProgress(q: LdaFilingQuery, d: ToolDeps, o: SearchOpts = {}) {
  const listen = o.listen ?? ((fn: WaitListener) => onWait("lda", fn));
  const search = o.search ?? searchAndHunt;
  return withProgress((report) => {
    const stop = listen((waitSec, asked) => report({ wait: asked ? { asked: true, waitSec } : { asked: false } }));
    return search(q, { ...d, onRead: (rows) => report({ read: rows.length }) }).finally(stop);
  });
}
