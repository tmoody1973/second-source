// Streams a chat completion through Vercel AI Gateway (OpenAI-compatible). The request shape is Phase 0's
// scripts/phase0/mdl/run.mjs call(), streamed. Docs checked: /websites/vercel_ai-gateway (chat completions streaming,
// manual prompt caching with cache_control: ephemeral, reasoning_effort).
import { ModelPaused } from "./paused";

const URL = "https://ai-gateway.vercel.sh/v1/chat/completions";
const TIMEOUT_MS = 240_000;
const MAX_TOKENS = 8000;

export type ChatModel = "anthropic/claude-sonnet-5.5" | "google/gemini-3.8-flash";
export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type ChatRequest = {
  model: ChatModel;
  messages: readonly ChatMessage[];
  fetchImpl?: typeof fetch;
  /** Aborts the upstream request when the caller leaves. */
  signal?: AbortSignal;
  /** Called with the cost, in dollars, AI Gateway reports for this call (its usage chunk), so it is charged (security review I1). */
  onUsage?: (costUsd: number) => void;
};

/** Anthropic system turns become one text block marked as a cache point (Phase 0: about a third off Sonnet's cost). */
function wireMessages(model: ChatModel, messages: readonly ChatMessage[]): readonly unknown[] {
  if (!model.startsWith("anthropic/")) return messages;
  return messages.map((m) => (m.role === "system" ? { role: m.role, content: [{ type: "text", text: m.content, cache_control: { type: "ephemeral" } }] } : m));
}

/** Thrown after every received delta has been yielded, when the reply did not arrive whole. Carries no key and no body. */
export class GatewayCutOffError extends Error {
  readonly code = "reply_cut_off";
  constructor(readonly reason: "no_done" | "length") {
    super(`AI Gateway reply was cut off (${reason})`);
    this.name = "GatewayCutOffError";
  }
}

type Parsed = { content: string | null; finish: string | null; costUsd: number | null };

/** A dollar figure the gateway sent as a number or a decimal string; null when it is missing or not a sane cost. */
function dollars(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * The call's cost from its usage chunk (stream_options.include_usage). The OpenAI-compatible docs do not name the field: the usage's
 * `cost`, else the gateway's providerMetadata cost (the generation record's figure, which the docs say the response also carries).
 * ponytail: unverified against a live panel; when neither is sent the call keeps its estimate (lib/limits/meter.ts).
 */
function costOf(json: { usage?: { cost?: unknown }; providerMetadata?: { gateway?: { cost?: unknown } }; provider_metadata?: { gateway?: { cost?: unknown } } }): number | null {
  return dollars(json.usage?.cost) ?? dollars(json.providerMetadata?.gateway?.cost) ?? dollars(json.provider_metadata?.gateway?.cost);
}

/** One `data:` payload. Throws on a bad line: a cut-off reply must be visible. */
function parsePayload(payload: string): Parsed {
  let json: { choices?: { delta?: { content?: unknown }; finish_reason?: unknown }[]; error?: unknown } & Parameters<typeof costOf>[0];
  try {
    json = JSON.parse(payload);
  } catch {
    throw new Error("AI Gateway sent a malformed stream line; the reply is cut off");
  }
  if (json.error !== undefined) throw new Error("AI Gateway reported an error in the stream");
  const choice = json.choices?.[0];
  const content = choice?.delta?.content;
  const finish = choice?.finish_reason;
  return { content: typeof content === "string" && content !== "" ? content : null, finish: typeof finish === "string" ? finish : null, costUsd: costOf(json) };
}

/** What one SSE line means: a parsed chunk, the end of the stream, or nothing (blank, comment, other field). */
function readLine(raw: string): Parsed | "done" | null {
  const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
  if (!line.startsWith("data:")) return null;
  const payload = line.slice(5).trim();
  if (payload === "[DONE]") return "done";
  return payload === "" ? null : parsePayload(payload);
}

export async function* streamChat(req: ChatRequest): AsyncGenerator<string, void, undefined> {
  const key = process.env.AI_GATEWAY_API_KEY;
  if (!key) throw new Error("AI_GATEWAY_API_KEY is not set");
  let res: Response;
  try {
    res = await (req.fetchImpl ?? fetch)(URL, {
      method: "POST",
      signal: req.signal ? AbortSignal.any([req.signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: req.model, messages: wireMessages(req.model, req.messages), stream: true, stream_options: { include_usage: true }, reasoning_effort: "low", max_tokens: MAX_TOKENS }),
    });
  } catch {
    // The cause is dropped on purpose: it could carry request headers.
    throw new Error("AI Gateway request failed before a response");
  }
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    if (res.status === 401 || res.status === 402 || res.status === 403) throw new ModelPaused(); // no credit, or the key refused
    throw new Error(`AI Gateway returned ${res.status}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finish: string | null = null;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = done ? "" : (lines.pop() ?? "");
      for (const raw of lines) {
        const item = readLine(raw);
        if (item === "done") {
          if (finish === "length") throw new GatewayCutOffError("length"); // the token cap truncated the program
          return;
        }
        if (!item) continue;
        if (item.finish) finish = item.finish;
        if (item.costUsd !== null) req.onUsage?.(item.costUsd);
        if (item.content) yield item.content;
      }
      if (done) throw new GatewayCutOffError("no_done");
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
