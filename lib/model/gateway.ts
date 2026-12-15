// Streams a chat completion through Vercel AI Gateway (OpenAI-compatible). The request shape is Phase 0's
// scripts/phase0/mdl/run.mjs call(), streamed. Docs checked: /websites/vercel_ai-gateway (chat completions streaming,
// manual prompt caching with cache_control: ephemeral, reasoning_effort).
const URL = "https://ai-gateway.vercel.sh/v1/chat/completions";
const TIMEOUT_MS = 240_000;
const MAX_TOKENS = 8000;

export type ChatModel = "anthropic/claude-sonnet-5.5" | "google/gemini-3.8-flash";
export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type ChatRequest = { model: ChatModel; messages: readonly ChatMessage[]; fetchImpl?: typeof fetch };

/** Anthropic system turns become one text block marked as a cache point (Phase 0: about a third off Sonnet's cost). */
function wireMessages(model: ChatModel, messages: readonly ChatMessage[]): readonly unknown[] {
  if (!model.startsWith("anthropic/")) return messages;
  return messages.map((m) => (m.role === "system" ? { role: m.role, content: [{ type: "text", text: m.content, cache_control: { type: "ephemeral" } }] } : m));
}

/** The content of one `data:` payload, or null when it carries none. Throws on a bad line: a cut-off reply must be visible. */
function contentOf(payload: string): string | null {
  let json: { choices?: { delta?: { content?: unknown } }[]; error?: unknown };
  try {
    json = JSON.parse(payload);
  } catch {
    throw new Error("AI Gateway sent a malformed stream line; the reply is cut off");
  }
  if (json.error !== undefined) throw new Error("AI Gateway reported an error in the stream");
  const content = json.choices?.[0]?.delta?.content;
  return typeof content === "string" && content !== "" ? content : null;
}

/** What one SSE line means: a content delta, the end of the stream, or nothing (blank, comment, other field). */
function readLine(raw: string): { content: string } | "done" | null {
  const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
  if (!line.startsWith("data:")) return null;
  const payload = line.slice(5).trim();
  if (payload === "[DONE]") return "done";
  if (payload === "") return null;
  const content = contentOf(payload);
  return content === null ? null : { content };
}

export async function* streamChat(req: ChatRequest): AsyncGenerator<string, void, undefined> {
  const key = process.env.AI_GATEWAY_API_KEY;
  if (!key) throw new Error("AI_GATEWAY_API_KEY is not set");
  let res: Response;
  try {
    res = await (req.fetchImpl ?? fetch)(URL, {
      method: "POST",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: req.model, messages: wireMessages(req.model, req.messages), stream: true, reasoning_effort: "low", max_tokens: MAX_TOKENS }),
    });
  } catch {
    // The cause is dropped on purpose: it could carry request headers.
    throw new Error("AI Gateway request failed before a response");
  }
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    throw new Error(`AI Gateway returned ${res.status}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = done ? "" : (lines.pop() ?? "");
      for (const raw of lines) {
        const item = readLine(raw);
        if (item === "done") return;
        if (item) yield item.content;
      }
      if (done) return;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
