// Task 29: the working view is built only from the agent's real events: a tool call as it starts and ends, with its source and
// a real count, and each model step. No model text, no invented step.
import { describe, expect, it } from "vitest";
import { activityTracker } from "@/lib/ask/activity";
import type { Activity } from "@/lib/stream/events";

const ev = (type: string, data: Record<string, unknown>) => ({ type, data });
const run = (...es: { type: string; data: Record<string, unknown> }[]): Activity[] => {
  const t = activityTracker();
  return es.flatMap((e) => t(e));
};
const req = (callId: string, name: string, input: unknown = {}) => ev("call.requested", { callId, capability: { name }, input });
const settled = (callId: string, output: unknown, outcome = "completed") => ev("call.settled", { callId, outcome, output });

describe("activityTracker", () => {
  it("a model step runs from model.started to model.settled", () => {
    expect(run(ev("model.started", { modelId: "x", attempt: 1 }), ev("model.settled", { outcome: "completed" }))).toEqual([
      { id: "model:1", step: "model", state: "running" },
      { id: "model:1", step: "model", state: "done" },
    ]);
  });

  it("a retried model attempt is the same step, not a new one", () => {
    expect(run(ev("model.started", {}), ev("model.started", {}), ev("model.settled", { outcome: "failed" })).map((a) => `${a.id} ${a.state}`)).toEqual(["model:1 running", "model:1 running", "model:1 failed"]);
  });

  it("a lobbying search: running with its source, then done with the filings found and the hunts' leads", () => {
    const out = run(
      req("c1", "search_lobbying", { filing_specific_lobbying_issues: '"NO FAKES"' }),
      settled("c1", { status: "ok", source: "lda", records: [{}, {}, {}], hunts: { status: "ok", leadCount: 7, hunted: 3, filingUuids: [] } }),
    );
    expect(out).toEqual([
      { id: "c1", step: "search_lobbying", state: "running", source: "lda" },
      { id: "c1", step: "search_lobbying", state: "done", source: "lda", count: 3 },
      { id: "c1:hunts", step: "hunts", state: "done", count: 7, hunted: 3, of: 3 },
    ]);
  });

  it("says when the hunts covered only part of the filings, and when the search was cut short (fix round 1)", () => {
    const records = Array.from({ length: 41 }, () => ({}));
    const out = run(req("c1", "search_lobbying"), settled("c1", { status: "ok", source: "lda", records, truncated: true, hunts: { status: "ok", leadCount: 18, hunted: 40, filingUuids: [] } }));
    expect(out.slice(1)).toEqual([
      { id: "c1", step: "search_lobbying", state: "done", source: "lda", count: 41, truncated: true },
      { id: "c1:hunts", step: "hunts", state: "done", count: 18, hunted: 40, of: 41 },
    ]);
  });

  it("a bill search lda.gov was too busy to finish says so (the CHIPS run, 2026-12-17)", () => {
    const out = run(req("c1", "search_lobbying"), settled("c1", { status: "ok", source: "lda", records: [{}, {}], truncated: true, busy: true }));
    expect(out.at(-1)).toEqual({ id: "c1", step: "search_lobbying", state: "done", source: "lda", count: 2, truncated: true, busy: true });
  });

  it("a busy bill search carries the days the filings read were posted, even when the list was not cut (Job C)", () => {
    const out = run(req("c1", "search_lobbying"), settled("c1", { status: "ok", source: "lda", records: [{}, {}], busy: true, posted: { from: "2022-10-20", to: "2024-05-24" } }));
    expect(out.at(-1)).toEqual({ id: "c1", step: "search_lobbying", state: "done", source: "lda", count: 2, busy: true, posted: { from: "2022-10-20", to: "2024-05-24" } });
    const bad = run(req("c2", "search_lobbying"), settled("c2", { status: "ok", source: "lda", records: [{}], busy: true, posted: { from: "soon", to: "2024-05-24" } }));
    expect(bad.at(-1)).toEqual({ id: "c2", step: "search_lobbying", state: "done", source: "lda", count: 1, busy: true });
  });

  // Ruling 2 (2026-12-18): a bill search sends the ranked clients' forms only; the count is every form it read, and the ranked
  // clients' boxes and how many clients there were ride along, so the map's line can say who was drawn and who was not.
  it("a ranked bill search counts every form read, not the forms sent, and carries the ranked clients", () => {
    const ranked = { clients: 315, top: [{ client: { id: 52864, name: "SK HYNIX" }, forms: 3 }, { client: { id: 7, name: "X" }, forms: 2 }] };
    const out = run(req("c1", "search_lobbying"), settled("c1", { status: "ok", source: "lda", records: [{}, {}, {}], total: 507, ranked }));
    expect(out.at(-1)).toEqual({ id: "c1", step: "search_lobbying", state: "done", source: "lda", count: 507, ranked: { ids: ["client:52864", "client:7"], clients: 315 } });
    const odd = run(req("c2", "search_lobbying"), settled("c2", { status: "ok", source: "lda", records: [{}], total: -1, ranked: { clients: "x", top: [] } }));
    expect(odd.at(-1)).toEqual({ id: "c2", step: "search_lobbying", state: "done", source: "lda", count: 1 });
  });

  // Rulings 3 and 4 (2026-12-18): the map completes the ranked set from the records, so each ranked record's newest form, its
  // outside firm and its name family ride along, checked for shape; the bill's label and title name the ranking on the map's line.
  it("a ranked bill search carries each record's form, firm and family, and the bill, when every part has its shape", () => {
    const top = [
      { client: { id: 1, name: "INTEL CORPORATION" }, forms: 2, ref: "lda:aaa", newest: "2023-01-20", family: "intel", firm: { id: 9, name: "LOCKE LORD LLP" }, rank: 1, familyForms: 7, familyRecords: 4, notDrawn: 1 },
      { client: { id: 2, name: "XCEL ENERGY INC" }, forms: 7, ref: "lda:bbb", newest: null, family: "xcel energy", firm: null, rank: 2, familyForms: 7, familyRecords: 1, notDrawn: 0 },
    ];
    const ranked = { clients: 315, bill: { label: "H.R. 4346", title: "CHIPS and Science Act" }, top };
    const out = run(req("c1", "search_lobbying"), settled("c1", { status: "ok", source: "lda", records: [{}], total: 507, ranked }));
    expect(out.at(-1)).toMatchObject({ ranked: {
      ids: ["client:1", "client:2"], clients: 315, bill: { label: "H.R. 4346", title: "CHIPS and Science Act" },
      records: [
        { id: 1, name: "INTEL CORPORATION", ref: "lda:aaa", date: "2023-01-20", family: "intel", firm: { id: 9, name: "LOCKE LORD LLP" }, rank: 1, familyForms: 7, familyRecords: 4, notDrawn: 1 },
        { id: 2, name: "XCEL ENERGY INC", ref: "lda:bbb", date: null, family: "xcel energy", firm: null, rank: 2, familyForms: 7, familyRecords: 1, notDrawn: 0 },
      ],
    } });
    const bad = run(req("c2", "search_lobbying"), settled("c2", { status: "ok", source: "lda", records: [{}], total: 1, ranked: { ...ranked, top: [{ ...top[0], ref: "https://x" }] } }));
    expect(bad.at(-1)).toMatchObject({ ranked: { ids: ["client:1"], clients: 315 } });
    expect((bad.at(-1) as { ranked: object }).ranked).not.toHaveProperty("records");
  });

  it("run_hunts: the filings it could hunt out of those it was given", () => {
    const out = run(req("c2", "run_hunts", { filingUuids: ["a", "b", "c"] }), settled("c2", { status: "ok", hunted: 2, notInCache: ["c"], leadCount: 4, leads: [] }));
    expect(out.at(-1)).toEqual({ id: "c2", step: "run_hunts", state: "done", count: 4, hunted: 2, of: 3 });
  });

  it("'no records found' and 'could not check' stay two different states", () => {
    expect(run(req("c1", "search_lobbying"), settled("c1", { status: "none", source: "lda" })).at(-1)).toEqual({ id: "c1", step: "search_lobbying", state: "none", source: "lda" });
    expect(run(req("c2", "get_bill", { congress: 119, type: "s", number: 1367 }), settled("c2", { status: "could_not_check", source: "congress", reason: "timeout" })).at(-1)).toEqual({
      id: "c2",
      step: "get_bill",
      state: "could_not_check",
      source: "congress",
      detail: "S. 1367",
      cause: "timeout", // rules review I1: the row says why
    });
  });

  it("hunts that did not run say failed; a call that failed says failed", () => {
    expect(run(req("c1", "search_lobbying"), settled("c1", { status: "ok", source: "lda", records: [{}], hunts: { status: "failed" } })).at(-1)).toEqual({ id: "c1:hunts", step: "hunts", state: "failed" });
    expect(run(req("c2", "get_filing"), settled("c2", undefined, "failed")).at(-1)).toEqual({ id: "c2", step: "get_filing", state: "failed", source: "lda" });
  });

  it("a bill lookup names the bill from the validated input only", () => {
    expect(run(req("c1", "get_bill", { congress: 119, type: "hr", number: 2794 }))[0]).toMatchObject({ detail: "H.R. 2794", source: "congress" });
    expect(run(req("c2", "get_bill", { congress: 119, type: "hr", number: "2794; drop" }))[0]).not.toHaveProperty("detail");
    expect(run({ type: "call.requested", data: { callId: "c3", capability: { name: "get_bill" }, inputError: { message: "bad" } } })).toEqual([]);
  });

  it("counts links checked and leads from run_hunts; a tool it does not know is not shown", () => {
    expect(run(req("c1", "get_links"), settled("c1", { status: "ok", links: [{}, {}] })).at(-1)).toEqual({ id: "c1", step: "get_links", state: "done", count: 2 });
    expect(run(req("c2", "run_hunts"), settled("c2", { status: "ok", leadCount: 4 })).at(-1)).toEqual({ id: "c2", step: "run_hunts", state: "done", count: 4 });
    expect(run(req("c3", "eve__task_wait"), settled("c3", {}))).toEqual([]);
  });

  it("ignores text and reasoning deltas: no model words reach the working view", () => {
    expect(run(ev("content.delta", { partId: "a", kind: "reasoning", delta: "I think" }), ev("content.delta", { partId: "b", kind: "text", delta: "root" }))).toEqual([]);
  });
});

// Task 12, steps 2 and 3: a search's progress snapshots (lib/agent/progress.ts) keep its row running with the filings read so
// far and lda.gov's wait, only when each part has its shape.
describe("a lobbying search while it runs", () => {
  const progress = (callId: string, output: unknown) => ev("call.progress", { callId, output });
  it("a wait lda.gov asked for, and the filings read so far, ride on the running row", () => {
    const out = run(req("c1", "search_lobbying"), progress("c1", { status: "progress", wait: { asked: true, waitSec: 38 } }), progress("c1", { status: "progress", read: 75, wait: { asked: true, waitSec: 38 } }));
    expect(out.slice(1)).toEqual([
      { id: "c1", step: "search_lobbying", state: "running", source: "lda", waitSec: 38 },
      { id: "c1", step: "search_lobbying", state: "running", source: "lda", count: 75, waitSec: 38 },
    ]);
  });

  it("a limit with no number says no number", () => {
    expect(run(req("c1", "search_lobbying"), progress("c1", { status: "progress", wait: { asked: false } })).at(-1)).toEqual({ id: "c1", step: "search_lobbying", state: "running", source: "lda", limited: true });
  });

  it("nothing for a snapshot out of shape, another tool's, or a call it never saw", () => {
    expect(run(req("c1", "search_lobbying"), progress("c1", { status: "progress", read: -1, wait: { asked: true, waitSec: "38" } }))).toHaveLength(1);
    expect(run(req("c1", "search_lobbying"), progress("c1", { status: "ok", read: 3 }))).toHaveLength(1);
    expect(run(req("c2", "get_filing"), progress("c2", { status: "progress", read: 3 }))).toHaveLength(1);
    expect(run(progress("c9", { status: "progress", read: 3 }))).toEqual([]);
  });
});
