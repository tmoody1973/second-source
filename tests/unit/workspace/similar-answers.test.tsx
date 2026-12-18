// @vitest-environment jsdom
// Ruling 6 (decision 039): a similar-name line's answer goes through resolve_near_match for display only, with the line's ref.
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useSimilarAnswers } from "@/components/workspace/use-similar-answers";
import type { LinkView } from "@/lib/map/display";

const INV = "6f1e2a3b-0000-4000-8000-000000000001";
const line: LinkView = { from: "client:1", to: "client:2", relationship: "same_as", recordRef: "lda:00000000-0000-4000-8000-000000000002", tier: "tentative" };

describe("useSimilarAnswers", () => {
  it("sends a display-only answer with the line's record, then keeps a confirm or reject by line", async () => {
    const call = vi.fn(async () => ({ status: "ok" }));
    const { result } = renderHook(() => useSimilarAnswers(INV, { resolve_near_match: call }));
    await act(() => result.current!.decide(line, "open"));
    expect(result.current!.decided.size).toBe(0);
    await act(() => result.current!.decide(line, "reject"));
    expect(call).toHaveBeenLastCalledWith({ investigationId: INV, a: "client:1", b: "client:2", decision: "reject", evidenceRefs: [line.recordRef], displayOnly: true });
    expect(result.current!.decided.get("client:1|client:2")).toBe("reject");
  });

  it("a failed save keeps nothing and rejects, so the line shows the error; no investigation, no control", async () => {
    const call = vi.fn(async () => Promise.reject(new Error("You already answered this pair on this map: not the same. That answer stays; it cannot be changed.")));
    const { result } = renderHook(() => useSimilarAnswers(INV, { resolve_near_match: call }));
    await expect(act(() => result.current!.decide(line, "confirm"))).rejects.toThrow(/already answered/);
    expect(result.current!.decided.size).toBe(0);
    expect(renderHook(() => useSimilarAnswers(null, { resolve_near_match: call })).result.current).toBeNull();
  });
});
