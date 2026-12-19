// Streaming wave, item 3: one line that always says what is happening right now, from the same events as the working list.
// It names only steps still running, so it never claims work that has finished or never began; in Everyone's words or the
// forms' own terms; and it goes away when the answer ends.
import { describe, expect, it } from "vitest";
import type { StreamEvent } from "@/lib/stream/events";
import { liveStatus } from "@/lib/workspace/live-status";
import { startWork, workEvent, type WorkLog } from "@/lib/workspace/work-log";

const act = (id: string, step: string, state: string, extra: Record<string, unknown> = {}): StreamEvent => ({ type: "activity", atMs: 0, id, step, state, ...extra }) as StreamEvent;
const feed = (es: StreamEvent[]): WorkLog => es.reduce((l, e, i) => workEvent(l, e, i * 100), startWork("Who lobbied on S. 1367?"));
const node = 'n1 = MapNode("client:1", "organization", "X", null, "tentative")\n';

describe("the one-line status", () => {
  it("before anything comes back it says the answer is starting", () => {
    expect(liveStatus(startWork("q"), false)).toBe("Starting");
  });

  it("names every step still running, once each, in the order they began, then the map and the panel", () => {
    const l = feed([
      act("card:count", "count_bill", "running", { source: "lda", detail: "S. 1367" }),
      act("c1", "search_lobbying", "running", { source: "lda" }),
      act("c2", "search_lobbying", "running", { source: "lda" }),
    ]);
    expect(liveStatus(l, false)).toBe("Counting the filings that name S. 1367 · Searching Senate LDA filings");
    expect(liveStatus(l, true)).toBe("Counting the forms that name S. 1367 · Searching the lobbying forms");
    const drawing = feed([act("card:count", "count_bill", "running", { source: "lda", detail: "S. 1367" }), { type: "statements", target: "map", text: node }]);
    expect(liveStatus(drawing, false)).toBe("Counting the filings that name S. 1367 · Writing the map");
    const filling = feed([{ type: "statements", target: "map", text: node }, { type: "statements", target: "panel", text: "t = TextBlock(\"x\")\n" }]);
    expect(liveStatus(filling, false)).toBe("Filling the panel");
    expect(liveStatus(filling, true)).toBe("Filling your panel");
  });

  it("a finished step drops out; the server's own card does not count as the panel being filled", () => {
    const l = feed([
      act("m1", "model", "running"),
      act("m1", "model", "done"),
      act("c1", "search_lobbying", "running", { source: "lda" }),
      act("c1", "search_lobbying", "done", { source: "lda", count: 41 }),
      { type: "statements", target: "panel", text: "bill_card = BillTimeline()\n", by: "app" },
      act("m2", "model", "running"),
    ]);
    expect(liveStatus(l, false)).toBe("Reading what came back");
  });

  it("says when lda.gov asked us to wait, for as long as the step still runs (the CHIPS run, 2026-12-17)", () => {
    const l = feed([act("card:count", "count_bill", "running", { source: "lda", detail: "H.R. 4346" }), act("card:count", "count_bill", "running", { source: "lda", detail: "H.R. 4346", waitSec: 46 })]);
    expect(liveStatus(l, false)).toBe("Counting the filings that name H.R. 4346 · lda.gov asked us to wait 46 s");
    expect(liveStatus(l, true)).toBe("Counting the forms that name H.R. 4346 · lda.gov asked us to wait 46 s");
  });

  it("a limit lda.gov did not put a number on is said without one", () => {
    const l = feed([act("card:count", "count_bill", "running", { source: "lda", detail: "H.R. 4346", limited: true })]);
    expect(liveStatus(l, false)).toBe("Counting the filings that name H.R. 4346 · lda.gov is limiting requests");
  });

  // Job D: the model could not answer and the map waits for the count. The line says why, what it waits for, and lda.gov's wait.
  it("the model could not answer: says so, that the map waits for the count, and lda.gov's wait; never 'Reading the question'", () => {
    const l = feed([
      act("model:1", "model", "running"),
      act("card:count", "count_bill", "running", { source: "lda", detail: "H.R. 4346" }),
      act("model:1", "model", "failed"),
      act("records_map", "records_map", "running", { detail: "Live answers are paused" }),
      act("card:count", "count_bill", "running", { source: "lda", detail: "H.R. 4346", waitSec: 46 }),
    ]);
    expect(liveStatus(l, false)).toBe("Counting the filings that name H.R. 4346 · Live answers are paused: the map will be drawn from the filings once they are counted · lda.gov asked us to wait 46 s");
    expect(liveStatus(l, true)).toBe("Counting the forms that name H.R. 4346 · Live answers are paused: the map will be drawn from the forms once they are counted · lda.gov asked us to wait 46 s");
  });

  // Fix round 1: "Show on the map" draws with no model; its row's detail is a phrase the line can carry (lib/ask/bill-map-run.ts).
  it("a bill's map drawn with no model: says so, then what it waits for", () => {
    const l = feed([
      act("card:count", "count_bill", "running", { source: "lda", detail: "S. 1367" }),
      act("records_map", "records_map", "running", { detail: "No model asked on this map" }),
    ]);
    expect(liveStatus(l, false)).toBe("Counting the filings that name S. 1367 · No model asked on this map: the map will be drawn from the filings once they are counted");
    expect(liveStatus(l, true)).toBe("Counting the forms that name S. 1367 · No model asked on this map: the map will be drawn from the forms once they are counted");
  });

  it("goes away when the answer is done or stops", () => {
    expect(liveStatus(feed([act("c1", "search_lobbying", "running"), { type: "done" }]), false)).toBeNull();
    expect(liveStatus(feed([act("c1", "search_lobbying", "running"), { type: "error", message: "x" }]), false)).toBeNull();
  });
});
