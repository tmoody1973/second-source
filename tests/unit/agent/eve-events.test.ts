import { describe, expect, it } from "vitest";
import { replyText } from "@/lib/ask/eve-events";
import { cutOffReason } from "@/lib/ask/session";
import { ModelPaused, refusesLive } from "@/lib/model/paused";

async function* of(...es: { type: string; data?: Record<string, unknown> }[]) {
  yield* es;
}
const collect = async (it: AsyncIterable<string>) => {
  const out: string[] = [];
  try {
    for await (const c of it) out.push(c);
    return { out, err: null };
  } catch (e) {
    return { out, err: e };
  }
};
const d = (partId: string, delta: string, kind?: string) => ({ type: "content.delta", data: { partId, delta, ...(kind ? { kind } : {}) } });
const settled = (outcome: string) => ({ type: "turn.settled", data: { outcome } });

describe("replyText", () => {
  it("yields text deltas in order and skips reasoning", async () => {
    const r = await collect(replyText(of(d("a", "think", "reasoning"), d("b", "root = ", "text"), d("a", "more"), d("b", "Stack([])"), settled("completed"))));
    expect(r).toEqual({ out: ["root = ", "Stack([])"], err: null });
  });
  it("a model that stopped at its length limit is cut off with reason length, after every chunk", async () => {
    const r = await collect(replyText(of(d("b", "root", "text"), { type: "model.settled", data: { finishReason: "length" } }, settled("completed"))));
    expect(r.out).toEqual(["root"]);
    expect(cutOffReason(r.err)).toBe("length");
  });
  it("a stream that ends with no settled turn is no_done", async () => {
    expect(cutOffReason((await collect(replyText(of(d("b", "x", "text"))))).err)).toBe("no_done");
  });
  it("a turn paused at the session's usage limit stops the reply there, as a length cut-off, without waiting on the prompt", async () => {
    async function* paused() {
      yield d("b", "root", "text");
      yield { type: "turn.paused", data: { awaiting: "continuation" } };
      await new Promise(() => undefined); // eve holds the stream open for an answer nobody here gives
    }
    const r = await collect(replyText(paused()));
    expect(r.out).toEqual(["root"]);
    expect(cutOffReason(r.err)).toBe("length");
  });
  it("a failed or cancelled turn is aborted", async () => {
    expect(cutOffReason((await collect(replyText(of(settled("failed"))))).err)).toBe("aborted");
  });
});

describe("replyText: steps", () => {
  it("puts a newline between text parts, so narration cannot glue onto the first statement", async () => {
    const r = await collect(replyText(of(d("a", "I will search first.", "text"), d("b", "root = Stack([])", "text"), settled("completed"))));
    expect(r.out.join("")).toBe("I will search first.\nroot = Stack([])");
  });
  it("adds no newline inside one part", async () => {
    const r = await collect(replyText(of(d("a", "ro", "text"), d("a", "ot"), settled("completed"))));
    expect(r.out.join("")).toBe("root");
  });
});

describe("replyText: run_hunts calls", () => {
  const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const call = (callId: string, input: unknown, extra: Record<string, unknown> = {}) => ({ type: "call.requested", data: { callId, capability: { name: "run_hunts" }, input, ...extra } });
  const listen = async (...es: { type: string; data?: Record<string, unknown> }[]) => {
    const seen: [string, readonly string[] | null][] = [];
    await collect(replyText(of(...es, settled("completed")), (id, u) => seen.push([id, u])));
    return seen;
  };
  it("reports each call's filings separately, with its call id", async () => {
    const seen = await listen(call("c1", { filing_uuids: [uuid(1)] }), call("c2", { filing_uuids: [uuid(2)] }), { type: "call.requested", data: { callId: "c3", capability: { name: "search_lobbying" }, input: { client_name: "x" } } });
    expect(seen).toEqual([["c1", [uuid(1)]], ["c2", [uuid(2)]]]);
  });
  it("ignores a call whose input was rejected, or that is over the tool's own limit or not uuids", async () => {
    expect(await listen(call("c1", { filing_uuids: [uuid(1)] }, { inputError: { message: "bad" } }))).toEqual([]);
    expect(await listen(call("c2", { filing_uuids: Array.from({ length: 41 }, (_, i) => uuid(i + 1)) }))).toEqual([]);
    expect(await listen(call("c3", { filing_uuids: ["not-a-uuid"] }))).toEqual([]);
    expect(await listen(call("c4", { filing_uuids: [] }))).toEqual([]);
  });
  it("takes a call back when it settles failed", async () => {
    const seen = await listen(call("c1", { filing_uuids: [uuid(1)] }), { type: "call.settled", data: { callId: "c1", outcome: "failed" } });
    expect(seen).toEqual([["c1", [uuid(1)]], ["c1", null]]);
  });
});

// Task 29: each lobbying search runs the hunts over the filings it returned, so the agent needs no separate run_hunts step.
describe("replyText: hunts that came with a lobbying search", () => {
  const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const searched = (callId: string, output: unknown, outcome = "completed") => ({ type: "call.settled", data: { callId, outcome, output } });
  const listen = async (...es: { type: string; data?: Record<string, unknown> }[]) => {
    const seen: [string, readonly string[] | null][] = [];
    await collect(replyText(of({ type: "call.requested", data: { callId: "s1", capability: { name: "search_lobbying" }, input: { client_name: "x" } } }, ...es, settled("completed")), (id, u) => seen.push([id, u])));
    return seen;
  };
  it("reports the filings a search hunted over, under the search's call id", async () => {
    expect(await listen(searched("s1", { status: "ok", records: [], hunts: { status: "ok", filingUuids: [uuid(1), uuid(2)] } }))).toEqual([["s1", [uuid(1), uuid(2)]]]);
  });
  it("reports nothing when the hunts did not run, or the filings are not uuids or over the limit", async () => {
    expect(await listen(searched("s1", { status: "ok", records: [] }))).toEqual([]);
    expect(await listen(searched("s1", { status: "ok", hunts: { status: "failed", filingUuids: [uuid(1)] } }))).toEqual([]);
    expect(await listen(searched("s1", { status: "ok", hunts: { status: "ok", filingUuids: ["nope"] } }))).toEqual([]);
    expect(await listen(searched("s1", { status: "ok", hunts: { status: "ok", filingUuids: Array.from({ length: 41 }, (_, i) => uuid(i + 1)) } }))).toEqual([]);
  });
  it("a search from another tool name supplies nothing", async () => {
    const seen: [string, readonly string[] | null][] = [];
    await collect(replyText(of({ type: "call.requested", data: { callId: "g1", capability: { name: "get_filing" }, input: {} } }, searched("g1", { status: "ok", hunts: { status: "ok", filingUuids: [uuid(1)] } }), settled("completed")), (id, u) => seen.push([id, u])));
    expect(seen).toEqual([]);
  });
});

describe("replyText: activity for the working view (Task 29)", () => {
  it("hands each tool call and model step to onActivity, in order, and still yields only the text", async () => {
    const seen: string[] = [];
    const r = await collect(
      replyText(
        of(
          { type: "model.started", data: {} },
          { type: "call.requested", data: { callId: "c1", capability: { name: "search_lobbying" }, input: { client_name: "x" } } },
          { type: "model.settled", data: { outcome: "completed", finishReason: "tool-calls" } },
          { type: "call.settled", data: { callId: "c1", outcome: "completed", output: { status: "none", source: "lda" } } },
          d("b", "root", "text"),
          settled("completed"),
        ),
        undefined,
        (a) => seen.push(`${a.step} ${a.state}`),
      ),
    );
    expect(r.out).toEqual(["root"]);
    expect(seen).toEqual(["model running", "search_lobbying running", "model done", "search_lobbying none"]);
  });
});


describe("replyText: the bill the agent looks up (Task 24b, rule 2)", () => {
  const ask = (callId: string, input: unknown, extra: Record<string, unknown> = {}) => ({ type: "call.requested", data: { callId, capability: { name: "get_bill" }, input, ...extra } });
  it("hears each get_bill input with the tool's shape, and nothing else", async () => {
    const seen: unknown[] = [];
    await collect(replyText(of(ask("b1", { congress: 119, type: "s", number: 1367 }), ask("b2", { congress: 119, type: "xx", number: 1 }), ask("b3", { congress: 119, type: "hr", number: 2794 }, { inputError: "bad" }), settled("completed")), undefined, undefined, (b) => seen.push(b)));
    expect(seen).toEqual([{ congress: 119, type: "s", number: 1367 }]);
  });

  it("hears the Gateway's cost of each model answer from usage.recorded (security review I2)", async () => {
    const heard: number[] = [];
    const usage = (costUsd?: number) => ({ type: "usage.recorded", data: { kind: "model", usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, ...(costUsd === undefined ? {} : { costUsd }) } } });
    await collect(replyText(of(usage(0.12), d("b", "root", "text"), usage(), usage(0.3), settled("completed")), undefined, undefined, undefined, (c) => heard.push(c)));
    expect(heard).toEqual([0.12, 0.3]);
  });

  // Fix 6c: the AI Gateway out of credit or refusing the key fails the turn with an error eve passes on; the reply says paused.
  it.each([
    [{ type: "model.settled", data: { outcome: "failed", error: { code: "MODEL_CALL_FAILED", message: "Insufficient funds: your AI Gateway credit balance is too low" } } }, settled("failed")],
    [{ type: "turn.settled", data: { outcome: "failed", error: { code: "MODEL_CALL_FAILED", message: "AI Gateway returned 401", hint: "Check the API key" } } }],
    [{ type: "session.ended", data: { outcome: "failed", error: { code: "MODEL_CALL_FAILED", message: "Unauthorized: invalid API key" } } }, settled("cancelled")],
  ])("a model call the gateway refuses throws ModelPaused, not a cut-off", async (...tail) => {
    const r = await collect(replyText(of(...(tail as { type: string; data?: Record<string, unknown> }[]))));
    expect(r.err).toBeInstanceOf(ModelPaused);
  });
  it("any other failed turn is still a cut-off", async () => {
    const r = await collect(replyText(of({ type: "turn.settled", data: { outcome: "failed", error: { code: "TURN_FAILED", message: "Turn failed" } } })));
    expect(cutOffReason(r.err)).toBe("aborted");
  });
});

describe("refusesLive", () => {
  it.each(["Insufficient funds", "credit balance too low", "AI Gateway returned 402", "AI Gateway returned 401", "AI Gateway returned 403", "Invalid API key", "Unauthorized", "quota exceeded", "free tier limit reached"])("%s → paused", (t) => {
    expect(refusesLive(t)).toBe(true);
  });
  it.each(["AI Gateway returned 500", "Turn failed", "content-filter: review the request against the provider's content policy", "AI Gateway returned 429"])("%s → not paused", (t) => {
    expect(refusesLive(t)).toBe(false);
  });
});
