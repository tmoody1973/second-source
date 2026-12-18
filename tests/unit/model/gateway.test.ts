import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GatewayCutOffError, streamChat, type ChatMessage } from "@/lib/model/gateway";
import { ModelPaused } from "@/lib/model/paused";

const KEY = "test-gateway-key-0123456789";
const enc = new TextEncoder();

/** A fake fetch whose body arrives in exactly the pieces given, and which records what it was sent. */
function fakeFetch(pieces: readonly string[], init: { status?: number; body?: string } = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string | URL | Request, i?: RequestInit) => {
    calls.push({ url: String(url), init: i ?? {} });
    if (init.status && init.status !== 200) return new Response(init.body ?? "", { status: init.status });
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (const p of pieces) c.enqueue(enc.encode(p));
        c.close();
      },
    });
    return new Response(stream, { status: 200 });
  }) as typeof fetch;
  return { impl, calls };
}

const delta = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
const collect = async (it: AsyncIterable<string>) => {
  const out: string[] = [];
  for await (const s of it) out.push(s);
  return out;
};
const MSGS: ChatMessage[] = [
  { role: "system", content: "SYSTEM RULES" },
  { role: "user", content: "question" },
];

beforeEach(() => vi.stubEnv("AI_GATEWAY_API_KEY", KEY));
afterEach(() => vi.unstubAllEnvs());

describe("streamChat request", () => {
  it("posts to the gateway with stream:true, reasoning_effort low and a bearer key", async () => {
    const f = fakeFetch(["data: [DONE]\n\n"]);
    await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl }));
    expect(f.calls[0]?.url).toBe("https://ai-gateway.vercel.sh/v1/chat/completions");
    const body = JSON.parse(String(f.calls[0]?.init.body));
    expect(body).toMatchObject({ model: "google/gemini-3.8-flash", stream: true, reasoning_effort: "low" });
    expect((f.calls[0]?.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    expect(body.messages).toEqual(MSGS); // not an Anthropic model: no cache_control
  });

  it("caps every panel and tap reply at 8,000 output tokens (security review I2)", async () => {
    const f = fakeFetch(["data: [DONE]\n\n"]);
    await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl }));
    expect(JSON.parse(String(f.calls[0]?.init.body)).max_tokens).toBe(8000);
  });

  it("marks Anthropic system blocks as ephemeral cache points and leaves other turns alone", async () => {
    const f = fakeFetch(["data: [DONE]\n\n"]);
    await collect(streamChat({ model: "anthropic/claude-sonnet-5.5", messages: MSGS, fetchImpl: f.impl }));
    const body = JSON.parse(String(f.calls[0]?.init.body));
    expect(body.messages[0]).toEqual({
      role: "system",
      content: [{ type: "text", text: "SYSTEM RULES", cache_control: { type: "ephemeral" } }],
    });
    expect(body.messages[1]).toEqual(MSGS[1]);
  });

  it("throws an error naming the variable, not a value, when the key is missing", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    const f = fakeFetch([]);
    await expect(collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl }))).rejects.toThrow("AI_GATEWAY_API_KEY is not set");
    expect(f.calls).toHaveLength(0);
  });

  it.each([429, 500])("a %i names the gateway and the status and never the key or Authorization header", async (status) => {
    const f = fakeFetch([], { status, body: `rate limited, echo: Bearer ${KEY}` });
    const err = await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl })).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    const text = `${(err as Error).message} ${(err as Error).stack}`;
    expect(text).toContain("AI Gateway");
    expect(text).toContain(String(status));
    expect(text).not.toContain(KEY);
    expect(text).not.toContain("Bearer");
  });

  // Fix 6c: no credit, or a key the gateway refuses, pauses live answers (a panel's model call), never the generic error.
  it.each([401, 402, 403])("a %i is ModelPaused, still without the key", async (status) => {
    const f = fakeFetch([], { status, body: `no credit, echo: Bearer ${KEY}` });
    const err = await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl })).catch((e: Error) => e);
    expect(err).toBeInstanceOf(ModelPaused);
    expect(`${(err as Error).message} ${(err as Error).stack}`).not.toContain(KEY);
  });

  it("a failing fetch is reported without echoing the key or the cause", async () => {
    const boom = (async () => {
      throw new Error(`socket hang up Authorization: Bearer ${KEY}`);
    }) as typeof fetch;
    const err = await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: boom })).catch((e: Error) => e);
    expect(String((err as Error).message)).toContain("AI Gateway");
    expect(`${(err as Error).message} ${(err as Error).stack}`).not.toContain(KEY);
  });
});

describe("streamChat SSE parsing", () => {
  it("yields content in order when a data line is split across chunks, at any byte", async () => {
    const whole = delta("Hel") + delta("lo, ") + delta("world") + "data: [DONE]\n\n";
    for (const cut of [1, 7, 20, 33, whole.length - 5]) {
      const f = fakeFetch([whole.slice(0, cut), whole.slice(cut)]);
      const out = await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl }));
      expect(out.join("")).toBe("Hello, world");
    }
  });

  it("keeps a multi-byte character split across chunks whole", async () => {
    const bytes = enc.encode(delta("é—✓") + "data: [DONE]\n\n");
    const at = bytes.indexOf(0xc3) + 1; // between the two bytes of é
    const impl = (async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(bytes.slice(0, at));
            c.enqueue(bytes.slice(at));
            c.close();
          },
        }),
      )) as typeof fetch;
    expect((await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: impl }))).join("")).toBe("é—✓");
  });

  it("[DONE] ends the stream: nothing after it is read", async () => {
    const f = fakeFetch([delta("a"), "data: [DONE]\n\n", delta("never")]);
    expect(await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl }))).toEqual(["a"]);
  });

  it("ignores blank keep-alive lines, ':' comments, other fields, CRLF, and deltas with no content", async () => {
    const f = fakeFetch([
      ": keep-alive\n\n",
      "\n\n",
      "event: message\r\n",
      delta("a").replace(/\n/g, "\r\n"),
      `data: ${JSON.stringify({ choices: [{ delta: { role: "assistant" } }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [{ delta: { content: "" } }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [], usage: { total_tokens: 3 } })}\n\n`,
      delta("b"),
      "data: [DONE]\n\n",
    ]);
    expect(await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl }))).toEqual(["a", "b"]);
  });

  it("reads a final data line that has no trailing newline (then reports the missing [DONE])", async () => {
    const f = fakeFetch([delta("a"), `data: ${JSON.stringify({ choices: [{ delta: { content: "z" } }] })}`]);
    const seen: string[] = [];
    const run = async () => {
      for await (const s of streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl })) seen.push(s);
    };
    await expect(run()).rejects.toMatchObject({ reason: "no_done" });
    expect(seen.join("")).toBe("az");
  });

  it("a final [DONE] with no trailing newline still ends cleanly", async () => {
    const f = fakeFetch([delta("a"), "data: [DONE]"]);
    expect(await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl }))).toEqual(["a"]);
  });

  it("a malformed JSON data line throws a clear error after the good content, never skipping silently", async () => {
    const f = fakeFetch([delta("a"), 'data: {"choices":[{"delta":{"content":"cut o\n\n', delta("b")]);
    const seen: string[] = [];
    const run = async () => {
      for await (const s of streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl })) seen.push(s);
    };
    await expect(run()).rejects.toThrow(/AI Gateway.*malformed/i);
    expect(seen).toEqual(["a"]);
  });

  it("an error object sent mid-stream throws without echoing it", async () => {
    const f = fakeFetch([delta("a"), `data: ${JSON.stringify({ error: { message: `bad Bearer ${KEY}` } })}\n\n`]);
    const err = await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl })).catch((e: Error) => e);
    expect((err as Error).message).toContain("AI Gateway");
    expect((err as Error).message).not.toContain(KEY);
  });
});

const finish = (reason: string) => `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: reason }] })}\n\n`;
async function drain(pieces: string[]) {
  const seen: string[] = [];
  let error: unknown;
  try {
    for await (const s of streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: fakeFetch(pieces).impl })) seen.push(s);
  } catch (e) {
    error = e;
  }
  return { seen, error };
}

describe("streamChat cut-off replies", () => {
  it("a body that closes without [DONE] yields every delta, then throws GatewayCutOffError no_done", async () => {
    const { seen, error } = await drain([delta("a"), delta("b")]);
    expect(seen).toEqual(["a", "b"]);
    expect(error).toBeInstanceOf(GatewayCutOffError);
    expect(error).toMatchObject({ code: "reply_cut_off", reason: "no_done" });
  });

  it("finish_reason length then [DONE] yields every delta, then throws reason length", async () => {
    const { seen, error } = await drain([delta("a"), delta("b"), finish("length"), "data: [DONE]\n\n"]);
    expect(seen).toEqual(["a", "b"]);
    expect(error).toBeInstanceOf(GatewayCutOffError);
    expect(error).toMatchObject({ code: "reply_cut_off", reason: "length" });
  });

  it("finish_reason stop then [DONE] ends normally", async () => {
    const { seen, error } = await drain([delta("a"), finish("stop"), "data: [DONE]\n\n"]);
    expect(seen).toEqual(["a"]);
    expect(error).toBeUndefined();
  });

  it("the error names the gateway and the reason, with no key, Bearer or body", async () => {
    const { error } = await drain([delta(`secret body ${KEY}`)]);
    const text = `${(error as Error).message} ${(error as Error).stack}`;
    expect(text).toContain("AI Gateway");
    expect(text).toContain("no_done");
    expect(text).not.toContain("Bearer");
    expect(text).not.toContain(KEY);
    expect(text).not.toContain("secret body");
  });
});

// Fix wave 1 (security review I1): panels and taps are charged what AI Gateway says they cost, from the stream's usage chunk.
describe("streamChat usage", () => {
  const usage = (u: unknown, extra: Record<string, unknown> = {}) => `data: ${JSON.stringify({ choices: [], usage: u, ...extra })}\n\n`;

  it("asks the gateway for the usage chunk", async () => {
    const f = fakeFetch(["data: [DONE]\n\n"]);
    await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl }));
    expect(JSON.parse(String(f.calls[0]?.init.body)).stream_options).toEqual({ include_usage: true });
  });

  it("reports the cost the usage chunk carries, once, as a number of dollars", async () => {
    const seen: number[] = [];
    const f = fakeFetch([delta("x"), usage({ prompt_tokens: 10, completion_tokens: 2, cost: 0.0123 }), "data: [DONE]\n\n"]);
    expect(await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl, onUsage: (c) => seen.push(c) }))).toEqual(["x"]);
    expect(seen).toEqual([0.0123]);
  });

  it("reads the gateway's providerMetadata cost (a string) when the usage has none", async () => {
    const seen: number[] = [];
    const f = fakeFetch([usage({ prompt_tokens: 10 }, { providerMetadata: { gateway: { cost: "0.004" } } }), "data: [DONE]\n\n"]);
    await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl, onUsage: (c) => seen.push(c) }));
    expect(seen).toEqual([0.004]);
  });

  it("reports nothing when no cost was sent, or a cost that is not a sane number", async () => {
    const seen: number[] = [];
    const f = fakeFetch([usage({ prompt_tokens: 10, cost: -1 }), usage({ cost: "abc" }), "data: [DONE]\n\n"]);
    await collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl, onUsage: (c) => seen.push(c) }));
    expect(seen).toEqual([]);
  });

  it("reports the cost before a cut-off error, so a reply cut off after its usage is still charged", async () => {
    const seen: number[] = [];
    const f = fakeFetch([delta("x"), usage({ cost: 0.01 })]);
    await expect(collect(streamChat({ model: "google/gemini-3.8-flash", messages: MSGS, fetchImpl: f.impl, onUsage: (c) => seen.push(c) }))).rejects.toBeInstanceOf(GatewayCutOffError);
    expect(seen).toEqual([0.01]);
  });
});
