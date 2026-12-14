import type { SourceName, SourceResult } from "./result";

type Bucket = { tokens: number; updatedAt: number };
// Requests allowed per window, per source (lda.gov 120/min with a key; OpenFEC 1000/hour).
const LIMITS: Partial<Record<SourceName, { max: number; windowMs: number }>> = {
  lda: { max: 120, windowMs: 60_000 },
  fec: { max: 1000, windowMs: 3_600_000 },
};
const buckets = new Map<SourceName, Bucket>();
const MAX_RETRY_WAIT_SEC = 30;

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export type GetJsonOpts = {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  /** The endpoint returns a paged list: a 200 without a `results` array is a bad body, not "none". */
  list?: boolean;
};

/** Replaces any api_key value so a URL is safe to log. */
export function redactUrl(url: URL | string): string {
  return String(url).replace(/(api_key=)[^&#\s]*/gi, "$1REDACTED");
}

async function takeToken(source: SourceName, sleep: (ms: number) => Promise<void>): Promise<void> {
  const limit = LIMITS[source];
  if (!limit) return;
  const now = Date.now();
  const b = buckets.get(source) ?? { tokens: limit.max, updatedAt: now };
  const refilled = Math.min(limit.max, b.tokens + ((now - b.updatedAt) / limit.windowMs) * limit.max);
  if (refilled >= 1) {
    buckets.set(source, { tokens: refilled - 1, updatedAt: now });
    return;
  }
  const waitMs = Math.ceil(((1 - refilled) / limit.max) * limit.windowMs);
  buckets.set(source, { tokens: 0, updatedAt: now });
  await sleep(waitMs);
}

function retryAfterSec(res: Response): number {
  const n = Number(res.headers.get("Retry-After"));
  return Number.isFinite(n) && n >= 0 ? n : 1;
}

async function attempt(
  source: SourceName, url: URL, init: RequestInit, timeoutMs: number, doFetch: typeof fetch,
): Promise<Response | "timeout" | "network"> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    return await doFetch(url, { ...init, signal: ctl.signal });
  } catch (e) {
    return ctl.signal.aborted || (e instanceof Error && e.name === "AbortError") ? "timeout" : "network";
  } finally {
    clearTimeout(timer);
  }
}

/**
 * GET one URL as JSON. On success the single row is the parsed body, unless the
 * body has an empty `results` array, which is "none". One retry on 429.
 */
export async function getJson(
  source: SourceName, url: URL, init: RequestInit, opts: GetJsonOpts = {},
): Promise<SourceResult<unknown>> {
  const { timeoutMs = 20_000, fetchImpl = fetch, sleepImpl = realSleep, list = false } = opts;
  let retried = false;
  for (;;) {
    await takeToken(source, sleepImpl);
    const res = await attempt(source, url, init, timeoutMs, fetchImpl);
    if (res === "timeout") return { status: "could_not_check", source, reason: "timeout" };
    if (res === "network") return { status: "could_not_check", source, reason: "server_error" };
    if (res.status === 429) {
      const wait = retryAfterSec(res);
      if (retried || wait > MAX_RETRY_WAIT_SEC) {
        return { status: "could_not_check", source, reason: "rate_limited", httpStatus: 429, retryAfterSec: wait };
      }
      retried = true;
      await sleepImpl(wait * 1000);
      continue;
    }
    if (res.status >= 500) return { status: "could_not_check", source, reason: "server_error", httpStatus: res.status };
    if (!res.ok) return { status: "could_not_check", source, reason: "bad_request", httpStatus: res.status };
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      return { status: "could_not_check", source, reason: "server_error", httpStatus: res.status };
    }
    const fetchedAt = new Date().toISOString();
    const results = (body as { results?: unknown } | null)?.results;
    if (list && !Array.isArray(results)) {
      return { status: "could_not_check", source, reason: "server_error", httpStatus: res.status };
    }
    if (Array.isArray(results) && results.length === 0) return { status: "none", fetchedAt };
    return { status: "ok", rows: [body], fetchedAt };
  }
}
