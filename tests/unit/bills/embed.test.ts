import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EmbedFailed, EMBEDDING_MODEL, embedQuery } from "@/lib/bills/embed";
import { EMBEDDING_DIMENSIONS } from "@/lib/db/schema";

const KEY = "test-key-not-real";
const vec = (n = EMBEDDING_DIMENSIONS) => Array.from({ length: n }, (_, i) => (i % 7) / 10);
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => vi.stubEnv("AI_GATEWAY_API_KEY", KEY));
afterEach(() => vi.unstubAllEnvs());

describe("embedQuery: one AI Gateway embeddings call", () => {
  it("asks for the stored vectors' model and size, and returns the vector and the cost the gateway reports", async () => {
    const fetchImpl = vi.fn(async () => reply({ object: "list", data: [{ index: 0, embedding: vec() }], usage: { prompt_tokens: 4 }, providerMetadata: { gateway: { cost: "0.00000008" } } }));
    const r = await embedQuery("AI voice cloning", { fetchImpl });
    expect(r.vector).toHaveLength(512);
    expect(r.costUsd).toBeCloseTo(0.00000008, 12);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://ai-gateway.vercel.sh/v1/embeddings");
    expect(JSON.parse(String(init.body))).toEqual({ model: EMBEDDING_MODEL, input: "AI voice cloning", dimensions: 512 });
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
  });

  it("returns a null cost when the gateway sends none", async () => {
    const r = await embedQuery("x", { fetchImpl: async () => reply({ data: [{ embedding: vec() }] }) });
    expect(r.costUsd).toBeNull();
  });

  it("fails without calling when there is no key", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    const fetchImpl = vi.fn();
    await expect(embedQuery("x", { fetchImpl })).rejects.toMatchObject({ reason: "no_key" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("names a refusal (no credit, key refused) apart from other statuses, and never carries the key", async () => {
    for (const [status, reason] of [[402, "refused"], [401, "refused"], [403, "refused"], [500, "status"], [429, "status"]] as const) {
      const e = await embedQuery("x", { fetchImpl: async () => reply({ error: { message: `bad ${KEY}` } }, status) }).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(EmbedFailed);
      expect(e).toMatchObject({ reason });
      expect(String((e as Error).message)).not.toContain(KEY);
    }
  });

  it("fails on no response, and on a reply of the wrong size or shape", async () => {
    await expect(embedQuery("x", { fetchImpl: async () => { throw new Error(`socket ${KEY}`); } })).rejects.toMatchObject({ reason: "no_response" });
    await expect(embedQuery("x", { fetchImpl: async () => reply({ data: [{ embedding: vec(1536) }] }) })).rejects.toMatchObject({ reason: "bad_reply" });
    await expect(embedQuery("x", { fetchImpl: async () => reply({ data: [] }) })).rejects.toMatchObject({ reason: "bad_reply" });
    await expect(embedQuery("x", { fetchImpl: async () => new Response("not json") })).rejects.toMatchObject({ reason: "bad_reply" });
  });
});
