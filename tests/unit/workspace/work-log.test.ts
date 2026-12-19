// Task 29: the "Working on it" list is built only from events the stream really sent. Every count is a real count; a step
// that failed says "Could not check" with its source; "no records found" stays its own words.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { StreamEvent } from "@/lib/stream/events";
import { startWork, workEvent, workRows, workSummary, type WorkLog } from "@/lib/workspace/work-log";

const act = (id: string, step: string, state: string, extra: Record<string, unknown> = {}): StreamEvent => ({ type: "activity", atMs: 0, id, step, state, ...extra }) as StreamEvent;
const node = (id: string) => `${id} = MapNode("client:${id.length}${id}", "organization", "X", null, "tentative")`;
const feed = (pairs: [StreamEvent, number][], q = "Who lobbied on S. 1367?"): WorkLog => pairs.reduce((l, [e, at]) => workEvent(l, e, at), startWork(q));
const rows = (l: WorkLog, now = 99_000) => workRows(l, now).map((r) => `${r.state} | ${r.label}${r.elapsed ? ` | ${r.elapsed}` : ""}`);

describe("the working view's rows", () => {
  it("before anything comes back: the map and the panel wait; nothing is made up", () => {
    expect(rows(startWork("q"))).toEqual(["waiting | Draw the map", "waiting | Build your panel"]);
  });

  it("each tool call as it starts and ends, with its source and real count, then the map with its boxes so far", () => {
    const l = feed([
      [act("model:1", "model", "running"), 300],
      [act("c1", "search_lobbying", "running", { source: "lda" }), 1600],
      [act("model:1", "model", "done"), 1610],
      [act("c1", "search_lobbying", "done", { source: "lda", count: 41 }), 4700],
      [act("c1:hunts", "hunts", "done", { count: 12 }), 4700],
      [act("model:2", "model", "running"), 5000],
      [{ type: "statements", target: "map", text: node("n1") }, 9000],
      [{ type: "statements", target: "map", text: node("n2") }, 9100],
    ]);
    expect(rows(l, 10_000)).toEqual([
      "done | Read the question | 1.3 s",
      "done | Searched lobbying filings · Senate LDA · 41 found | 3.1 s",
      "done | Ran the lead hunts · 12 possible leads",
      "done | Read what came back | 4.0 s",
      "running | Drawing the map · 2 boxes so far | 1.0 s",
      "waiting | Build your panel",
    ]);
  });

  it("the panel builds once its first statement arrives; done closes both", () => {
    const l = feed([
      [{ type: "statements", target: "map", text: node("n1") }, 9000],
      [{ type: "statements", target: "panel", text: 'root = Panel("X", [])' }, 12_000],
      [{ type: "done", timings: { firstStatementsMs: 9000, totalMs: 20_000 } }, 20_000],
    ]);
    expect(rows(l)).toEqual(["done | Drew the map · 1 box | 3.0 s", "done | Built your panel | 8.0 s"]);
    expect(l.phase).toBe("done");
  });

  it("no records found and could not check are different words; a failed call says could not check with its source", () => {
    const l = feed([
      [act("c1", "search_lobbying", "none", { source: "lda" }), 3000],
      [act("c2", "get_bill", "could_not_check", { source: "congress", detail: "S. 1367" }), 3500],
      [act("c3", "get_filing", "failed", { source: "lda" }), 3600],
      [act("c4", "search_lobbying", "done", { source: "lda", count: 0 }), 3700],
    ]);
    expect(rows(l).slice(0, 4)).toEqual([
      "none | Searched lobbying filings · Senate LDA · no records found",
      "could_not_check | Could not check S. 1367 · Congress.gov",
      "could_not_check | Could not check a filing · Senate LDA",
      "none | Searched lobbying filings · Senate LDA · no records found",
    ]);
  });

  it("never shows a negative time when the clock last ticked before the event arrived", () => {
    const l = feed([
      [act("c1", "search_lobbying", "running", { source: "lda" }), 1600],
      [{ type: "statements", target: "map", text: node("n1") }, 9000],
    ]);
    expect(rows(l, 8300)).toEqual(["running | Searching lobbying filings · Senate LDA | 6.7 s", "running | Drawing the map · 1 box so far | 0.0 s", "waiting | Build your panel"]);
  });

  it("names a bill only when the server sent its number", () => {
    expect(rows(feed([[act("c1", "get_bill", "running", { source: "congress", detail: "S. 1367" }), 100]]), 1100)[0]).toBe("running | Looking up S. 1367 · Congress.gov | 1.0 s");
    expect(rows(feed([[act("c1", "get_bill", "running", { source: "congress" }), 100]]), 1100)[0]).toBe("running | Looking up a bill · Congress.gov | 1.0 s");
  });

  it("an error stops the steps still running and marks the log failed; the map and panel that never began say so", () => {
    const l = feed([
      [act("c1", "search_lobbying", "running", { source: "lda" }), 100],
      [{ type: "error", message: "The answer could not be completed. Try again." }, 5000],
    ]);
    expect(l.phase).toBe("failed");
    expect(rows(l)).toEqual(["failed | Stopped: Searching lobbying filings · Senate LDA | 4.9 s", "none | No map drawn", "none | No panel built"]);
  });
});

// The CHIPS run (2026-12-17): lda.gov asked the app to wait, then was too busy to answer every page.
describe("lda.gov busy", () => {
  it("a limit with no number from lda.gov is worded as a limit, never as a request to wait", () => {
    const l = feed([[act("card:count", "count_bill", "running", { source: "lda", detail: "H.R. 4346", limited: true }), 0]]);
    expect(rows(l)[0]).toMatch(/ · lda\.gov is limiting requests/);
    expect(rows(l)[0]).not.toMatch(/asked us to wait/);
  });

  it("a running count says how long lda.gov asked us to wait; a finished one says what was read is not all", () => {
    const waiting = feed([
      [act("card:count", "count_bill", "running", { source: "lda", detail: "H.R. 4346" }), 0],
      [act("card:count", "count_bill", "running", { source: "lda", detail: "H.R. 4346", waitSec: 46 }), 900],
    ]);
    expect(rows(waiting)[0]).toMatch(/^running \| .*H\.R\. 4346.* · lda\.gov asked us to wait 46 s/);
    const done = feed([
      [act("card:count", "count_bill", "running", { source: "lda", detail: "H.R. 4346" }), 0],
      [act("card:count", "count_bill", "done", { source: "lda", detail: "H.R. 4346", count: 120, busy: true }), 900],
      [act("c1", "search_lobbying", "done", { source: "lda", count: 40, truncated: true, busy: true }), 900],
    ]);
    expect(rows(done)[0]).toMatch(/· 120 filings read; lda\.gov was busy, the rest not read/);
    expect(rows(done)[0]).not.toMatch(/wait/);
    expect(rows(done)[1]).toMatch(/· 40 read; lda\.gov was busy, the rest not read/);
  });
});

// Rules review I1: "no records found" means only that a source answered with nothing. lda.gov busy with nothing read, or a tool
// that could not check, says "Could not check" with the cause.
describe("could not check is never no records found", () => {
  it("a bill search lda.gov was too busy to answer, with nothing read: could not check, lda.gov busy", () => {
    const l = feed([[act("c1", "search_lobbying", "done", { source: "lda", count: 0, busy: true }), 3000]]);
    expect(rows(l)[0]).toBe("could_not_check | Could not check lobbying filings · Senate LDA · lda.gov was busy, none read");
    const count = feed([[act("card:count", "count_bill", "done", { source: "lda", detail: "S. 1367", count: 0, busy: true }), 3000]]);
    expect(rows(count)[0]).toBe("could_not_check | Could not check the filings that name S. 1367 · Senate LDA · lda.gov was busy, none read");
    expect(workSummary(feed([[act("c1", "search_lobbying", "done", { source: "lda", count: 0, busy: true }), 3000], [{ type: "done" }, 4000]]))).not.toMatch(/no records/i);
  });

  it("a cut list with nothing in it is not none either; a could-not-check names its cause when the tool gave one", () => {
    expect(rows(feed([[act("c1", "search_lobbying", "done", { source: "lda", count: 0, truncated: true }), 3000]]))[0]).toBe("could_not_check | Could not check lobbying filings · Senate LDA · the list was cut short");
    expect(rows(feed([[act("c2", "get_bill", "could_not_check", { source: "congress", detail: "S. 1367", cause: "timeout" }), 3000]]))[0]).toBe("could_not_check | Could not check S. 1367 · Congress.gov · no answer in time");
    expect(rows(feed([[act("c3", "search_lobbying", "could_not_check", { source: "lda", cause: "rate_limited" }), 3000]]))[0]).toBe("could_not_check | Could not check lobbying filings · Senate LDA · the request limit for the source was reached");
  });
});

describe("fix round 1", () => {
  it("hunt counts read 'possible leads', so they never contradict the map's leads; partial coverage is named", () => {
    const l = feed([
      [act("c1", "search_lobbying", "done", { source: "lda", count: 41, truncated: true }), 4700],
      [act("c1:hunts", "hunts", "done", { count: 18, hunted: 40, of: 41 }), 4700],
      [act("c2:hunts", "hunts", "done", { count: 0, hunted: 3, of: 3 }), 4800],
      [act("c3", "run_hunts", "done", { count: 1, hunted: 5, of: 5 }), 4900],
    ]);
    expect(rows(l).slice(0, 4).map((r) => r.replace(/ \| [\d.]+ s$/, ""))).toEqual([
      "done | Searched lobbying filings · Senate LDA · first 41 returned",
      "done | Ran the lead hunts on 40 of 41 filings · 18 possible leads",
      "done | Ran the lead hunts · no possible leads",
      "done | Ran the lead hunts · 1 possible lead",
    ]);
  });

  it("a step still running when the answer is done reads 'Stopped', never 'Now' and never 'Could not check'", () => {
    const l = feed([
      [act("c1", "search_lobbying", "running", { source: "lda" }), 1000],
      [act("c2", "get_bill", "failed", { source: "congress", detail: "S. 1367" }), 1500],
      [{ type: "done" }, 9000],
    ]);
    expect(rows(l).slice(0, 2)).toEqual(["failed | Stopped: Searching lobbying filings · Senate LDA | 8.0 s", "could_not_check | Could not check S. 1367 · Congress.gov"]);
  });

  it("an answer refused by the spending limit says it did not run, not 'Finished'", () => {
    const l = feed([
      [{ type: "limit", reason: "person_cap", message: "You have used today's answers." }, 300],
      [{ type: "done" }, 310],
    ]);
    expect(l.phase).toBe("refused");
    expect(workSummary(l)).toBe("Not run · spending limit");
    expect(rows(l)).toEqual(["none | No map drawn", "none | No panel built"]);
  });
});

describe("the one-line summary once the answer is done", () => {
  it("counts the filings the searches really returned, and the time to done", () => {
    const l = feed([
      [act("c1", "search_lobbying", "done", { source: "lda", count: 41 }), 4700],
      [act("c2", "search_lobbying", "done", { source: "lda", count: 3 }), 6000],
      [{ type: "done" }, 39_400],
    ]);
    expect(workSummary(l)).toBe("Checked 44 filings in 39 s");
  });
  it("with no search, says only how long it took; after an error, that it stopped", () => {
    expect(workSummary(feed([[{ type: "done" }, 2400]]))).toBe("Finished in 2 s");
    expect(workSummary(feed([[{ type: "error", message: "x" }, 2400]]))).toBe("Stopped after 2 s");
  });
  it("a stream the browser read all at once (a replay) takes the server's own time, never \"in 0 s\"", () => {
    const l = feed([
      [act("c1", "search_lobbying", "done", { source: "lda", count: 40 }), 30],
      [{ type: "done", timings: { firstStatementsMs: 17_899, totalMs: 28_100 } }, 40],
    ]);
    expect(workSummary(l)).toBe("Checked 40 filings in 28 s");
  });
  it("under half a second on both clocks reads \"under 1 s\"", () => {
    expect(workSummary(feed([[{ type: "done", timings: { firstStatementsMs: 1, totalMs: 2 } }, 40]]))).toBe("Finished in under 1 s");
  });
});

describe("the bill card the server streams first (streaming wave)", () => {
  it("its reads are rows of their own; its statements do not start the panel, so the map still counts as drawing", () => {
    const l = feed([
      [act("card:bill", "get_bill", "running", { source: "congress", detail: "S. 1367" }), 50],
      [act("card:count", "count_bill", "running", { source: "lda", detail: "S. 1367" }), 50],
      [act("card:bill", "get_bill", "done", { source: "congress", detail: "S. 1367" }), 900],
      [{ type: "statements", target: "panel", text: 'bill_card = BillTimeline({label: "S. 1367"})\n', by: "app" }, 900],
      [{ type: "statements", target: "map", text: node("n1") }, 9000],
    ]);
    expect(l.panelStartMs).toBeNull();
    expect(rows(l, 10_000)).toEqual([
      "done | Looked up S. 1367 · Congress.gov | 0.8 s",
      "running | Counting the filings that name S. 1367 · Senate LDA | 9.9 s",
      "running | Drawing the map · 1 box so far | 1.0 s",
      "waiting | Showing the bill card from the records; the rest of your panel is waiting",
    ]);
    const counted = feed([[act("card:count", "count_bill", "running", { source: "lda", detail: "S. 1367" }), 50], [act("card:count", "count_bill", "done", { source: "lda", detail: "S. 1367", count: 235 }), 20_050]]);
    expect(rows(counted, 21_000)[0]).toBe("done | Counted the filings that name S. 1367 · Senate LDA · 235 filings | 20.0 s");
  });

  // The owner's report (2026-12-17): the list said "No panel built" while the server's bill card was on screen.
  it("an answer that ends with only the server's bill card says the card was shown, never 'No panel built'", () => {
    const card: [StreamEvent, number] = [{ type: "statements", target: "panel", text: 'bill_card = BillTimeline({label: "H.R. 4346"})\n', by: "app" }, 900];
    expect(rows(feed([card, [{ type: "reply_cut_off", reason: "aborted" }, 5000]])).at(-1)).toBe("done | Showed the bill card from the records");
    expect(rows(feed([card, [{ type: "done" }, 5000]])).at(-1)).toBe("done | Showed the bill card from the records");
    expect(rows(feed([[{ type: "done" }, 5000]])).at(-1)).toBe("none | No panel built"); // nothing shown: says so
  });

  it("a committee board the server wrote (live, or a saved one after a refusal) is named as the board, never as a bill card", () => {
    const note: [StreamEvent, number] = [{ type: "statements", target: "panel", text: 'fallback_note = TextBlock("You have used today\'s free answers.")\n', by: "app" }, 100];
    const board: [StreamEvent, number] = [{ type: "statements", target: "panel", text: 'committee_board = CommitteeBoard({code: "SSBK"})\n', by: "app" }, 120];
    expect(rows(feed([note, board, [{ type: "limit", reason: "person_cap", message: "m" }, 130], [{ type: "done" }, 140]])).at(-1)).toBe("done | Showed the committee board from the records");
    expect(rows(feed([board, [{ type: "done" }, 140]])).at(-1)).toBe("done | Showed the committee board from the records");
    expect(rows(feed([board]), 500).at(-1)).toBe("waiting | Showing the committee board from the records");
  });

  it("a model the gateway refused: 'Live answers paused', the card's own rows kept, never 'Stopped'", () => {
    const l = feed([
      [act("card:count", "count_bill", "running", { source: "lda", detail: "H.R. 4346" }), 50],
      [act("card:count", "count_bill", "done", { source: "lda", detail: "H.R. 4346", count: 12 }), 4000],
      [{ type: "statements", target: "panel", text: 'bill_card = BillTimeline({label: "H.R. 4346"})\n', by: "app" }, 4000],
      [{ type: "model_paused" }, 4100],
      [{ type: "done" }, 4200],
    ]);
    expect(workSummary(l)).toBe("Live answers paused");
    expect(rows(l)[0]).toMatch(/^done \| Counted the filings that name H\.R\. 4346/);
    expect(rows(l).at(-1)).toBe("done | Showed the bill card from the records");
  });

  // Job D: the model could not answer, so the map waited for the count and was drawn from it.
  it("the map drawn from the records once the count landed has its own row; one the count never reached says so", () => {
    const l = feed([
      [act("records_map", "records_map", "running", { detail: "Live answers are paused" }), 1000],
      [act("records_map", "records_map", "done", { detail: "Live answers are paused", count: 13 }), 95_000],
    ]);
    expect(rows(l)[0]).toBe("done | Map from the records · 13 boxes | 94.0 s");
    const running = feed([[act("records_map", "records_map", "running"), 1000]]);
    expect(rows(running, 3000)[0]).toBe("running | Waiting for the count to draw the map from the records | 2.0 s");
    const late = feed([[act("records_map", "records_map", "running"), 1000], [act("records_map", "records_map", "could_not_check"), 270_000]]);
    expect(rows(late)[0]).toBe("could_not_check | Could not check every filing in time to draw the map | 269.0 s");
  });

  // Rules review I3: a failure while drawing is not "no records found", and records that were read but drew nothing say so.
  it("a map from the records that failed says could not check and why; one whose records drew nothing says nothing drawn", () => {
    const failed = feed([[act("records_map", "records_map", "running"), 1000], [act("records_map", "records_map", "could_not_check", { cause: "failed" }), 2000]]);
    expect(rows(failed)[0]).toBe("could_not_check | Could not check every filing in time to draw the map · an error stopped it | 1.0 s");
    const none = feed([[act("records_map", "records_map", "running"), 1000], [act("records_map", "records_map", "done", { count: 0 }), 2000]]);
    expect(rows(none)[0]).toBe("done | Map from the records · nothing drawn | 1.0 s");
  });
});


// Task 12, steps 2 and 3: the search step says lda.gov's wait and the filings read so far while it runs, not only after.
describe("a lobbying search while it runs", () => {
  it("a gated search's row carries the wait while running, then the count read so far; a wait-only update keeps the count", () => {
    const l = feed([
      [act("c1", "search_lobbying", "running", { source: "lda" }), 1800],
      [act("c1", "search_lobbying", "running", { source: "lda", waitSec: 38 }), 3000],
      [act("c1", "search_lobbying", "running", { source: "lda", count: 75, waitSec: 38 }), 9000],
    ]);
    expect(rows(l, 10_000)[0]).toBe("running | Searching lobbying filings · Senate LDA · 75 matching filings read so far · lda.gov asked us to wait 38 s | 8.2 s");
    const later = workEvent(l, act("c1", "search_lobbying", "running", { source: "lda", limited: true }), 9500);
    expect(rows(later, 10_000)[0]).toMatch(/· 75 matching filings read so far · lda\.gov asked us to wait 38 s/);
  });

  it("once done, the row says what the search returned, not the running count", () => {
    const l = feed([
      [act("c1", "search_lobbying", "running", { source: "lda", count: 75 }), 1800],
      [act("c1", "search_lobbying", "done", { source: "lda", count: 237, busy: true }), 27_300],
    ]);
    expect(rows(l)[0]).toBe("done | Searched lobbying filings · Senate LDA · 237 read; lda.gov was busy, the rest not read | 25.5 s");
  });
});

describe("the running count's words (fix round 1)", () => {
  it("says the filings are the matching ones, and one filing is one", () => {
    const one = feed([[act("c1", "search_lobbying", "running", { source: "lda", count: 1 }), 1800]]);
    expect(rows(one, 2000)[0]).toBe("running | Searching lobbying filings · Senate LDA · 1 matching filing read so far | 0.2 s");
  });
});

describe("a committee board's map (final review Important 3)", () => {
  it("the boxes the server drew are counted: the server's own board stream ends 'Drew the map · N boxes', never 'No map drawn'", () => {
    const es = readFileSync("tests/fixtures/streams/committee-first-ssbk.ndjson", "utf8").trim().split("\n").map((t) => JSON.parse(t) as StreamEvent);
    const boxes = es.reduce((n, e) => n + (e.type === "statements" && e.target === "map" ? (e.text.match(/^\s*\w+\s*=\s*MapNode\(/gm) ?? []).length : 0), 0);
    expect(boxes).toBeGreaterThan(0);
    const l = feed(es.map((e, i) => [e, 100 + i * 10] as [StreamEvent, number]), "Which Senate Banking members appear in Anthropic's money records?");
    const map = rows(l).find((r) => r.includes("map"));
    expect(map).toMatch(new RegExp(`^done \\| Drew the map · ${boxes} boxes`));
  });
});
