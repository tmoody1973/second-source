import { describe, expect, it } from "vitest";
import { replyText } from "@/lib/ask/eve-events";
import { cutOffReason } from "@/lib/ask/session";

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
  it("a failed or cancelled turn is aborted", async () => {
    expect(cutOffReason((await collect(replyText(of(settled("failed"))))).err)).toBe("aborted");
  });
});
