// The meaning vector of a typed phrase, for the meaning half of named-act search (lib/bills/search.ts). One call to Vercel AI
// Gateway's OpenAI-compatible POST /v1/embeddings: openai/text-embedding-3-small with `dimensions: 512`, the model and size the
// stored bill vectors were made with (scripts/bills/embed-bills.mjs; docs checked via Context7 /websites/vercel_ai-gateway,
// 2026-12-18). The model only turns words into numbers: it never sees a bill, names one or picks one.
import { EMBEDDING_DIMENSIONS } from "@/lib/db/schema";

const URL = "https://ai-gateway.vercel.sh/v1/embeddings";
export const EMBEDDING_MODEL = "openai/text-embedding-3-small";
/** Short: the word search answers on its own when this runs out (decision 052). */
const TIMEOUT_MS = 3000;

/** `costUsd`: what AI Gateway reported for the call (providerMetadata.gateway.cost), or null when it sent none. */
export type Embedded = { vector: number[]; costUsd: number | null };
export type Embedder = (text: string) => Promise<Embedded>;

/** Thrown on any failure. Carries no key, no body and no cause, only what went wrong. */
export class EmbedFailed extends Error {
  constructor(readonly reason: "no_key" | "no_response" | "refused" | "status" | "bad_reply", status?: number) {
    super(`AI Gateway embedding failed (${reason}${status ? ` ${status}` : ""})`);
    this.name = "EmbedFailed";
  }
}

function dollars(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export async function embedQuery(text: string, opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<Embedded> {
  const key = process.env.AI_GATEWAY_API_KEY;
  if (!key) throw new EmbedFailed("no_key");
  let res: Response;
  try {
    res = await (opts.fetchImpl ?? fetch)(URL, {
      method: "POST",
      signal: AbortSignal.timeout(opts.timeoutMs ?? TIMEOUT_MS),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: EMBEDDING_MODEL, input: text, dimensions: EMBEDDING_DIMENSIONS }),
    });
  } catch {
    throw new EmbedFailed("no_response"); // the cause is dropped: it could carry request headers
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw new EmbedFailed(res.status === 401 || res.status === 402 || res.status === 403 ? "refused" : "status", res.status);
  }
  const json = (await res.json().catch(() => null)) as { data?: { embedding?: unknown }[]; providerMetadata?: { gateway?: { cost?: unknown } } } | null;
  const vector = json?.data?.[0]?.embedding;
  if (!Array.isArray(vector) || vector.length !== EMBEDDING_DIMENSIONS || !vector.every((x) => typeof x === "number" && Number.isFinite(x))) throw new EmbedFailed("bad_reply");
  return { vector: vector as number[], costUsd: dollars(json?.providerMetadata?.gateway?.cost) };
}
