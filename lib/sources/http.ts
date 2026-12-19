import type { SourceName, SourceResult } from "./result";

type Bucket = { tokens: number; updatedAt: number };
// Requests allowed per window, per source; a call waits until every window of its source has room. lda.gov: 120/min with a
// key. OpenFEC (decision 054): this key's answers carry X-RateLimit-Limit 60 and X-RateLimit-Remaining comes back a minute
// later (checked 2026-12-18), and api.data.gov documents 1,000 an hour for a standard key, so both are kept.
const LIMITS: Partial<Record<SourceName, readonly { max: number; windowMs: number }[]>> = {
  lda: [{ max: 120, windowMs: 60_000 }],
  fec: [
    { max: 60, windowMs: 60_000 },
    { max: 1000, windowMs: 3_600_000 },
  ],
};
/** One bucket per source and window, keyed "fec:0". */
const buckets = new Map<string, Bucket>();
/**
 * The longest Retry-After a page is held for. lda.gov asked for 38 s and 46 s in Task 27; a first answer waits up to 60 s for
 * its bill count, and a count that runs past its wait still fills the cache for the next open. Past this, the page is
 * "could not check" and the search keeps what it already read (lib/sources/lda.ts).
 */
export const MAX_RETRY_WAIT_SEC = 60;
/** 429s answered by waiting, then the page is given up. */
const MAX_429_RETRIES = 2;
/** Waits before each retry of a timeout, a dropped connection or a 5xx: two retries, then the page is given up. */
const BACKOFF_MS = [1000, 3000] as const;
/**
 * One gate per source for this process: a 429 on any request holds every other request to that source until the wait is over,
 * so the other pages of a search do not each run into the same limit. ponytail: per process; the eve agent and the Next server
 * each keep their own, and lda.gov's limit is per key across both.
 */
const pausedUntil = new Map<SourceName, number>();
/** Whether the running pause's seconds came from the source's own Retry-After (true) or from our DEFAULT_RETRY_SEC (false). */
const pauseAsked = new Map<SourceName, boolean>();
/** `asked`: the seconds are the source's Retry-After; false when we chose them ourselves, and no one should say the source asked. */
export type WaitListener = (sec: number, asked: boolean) => void;
const listeners = new Map<SourceName, Set<WaitListener>>();

/**
 * Calls `fn` with the seconds a source asked this process to wait, each time a 429 starts or lengthens the pause, and once at
 * once, with the seconds left (rounded up), if a pause is already running: a panel opened mid-pause must still say so.
 */
export function onWait(source: SourceName, fn: WaitListener): () => void {
  const set = listeners.get(source) ?? new Set();
  set.add(fn);
  listeners.set(source, set);
  const left = Math.ceil(((pausedUntil.get(source) ?? 0) - Date.now()) / 1000);
  if (left > 0) fn(left, pauseAsked.get(source) ?? false);
  return () => void set.delete(fn);
}

/** Clears the limiter and the gates (tests only). */
export function resetHttpState(): void {
  buckets.clear();
  pausedUntil.clear();
  pauseAsked.clear();
}

/** Holds the request until the source's pause, if any, is over. */
async function gate(source: SourceName, sleep: (ms: number) => Promise<void>): Promise<void> {
  const ms = (pausedUntil.get(source) ?? 0) - Date.now();
  if (ms > 0) await sleep(ms);
}

function pause(source: SourceName, sec: number, asked: boolean): void {
  const until = Date.now() + sec * 1000;
  if (until <= (pausedUntil.get(source) ?? 0)) return;
  pausedUntil.set(source, until);
  pauseAsked.set(source, asked);
  for (const fn of listeners.get(source) ?? []) fn(sec, asked);
}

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

/**
 * The longest a call is held for its own limiter token (final review Important 1). A burst of live boards on one instance would
 * otherwise queue calls minutes out, past the route's 300 s; past this the call is "could not check" at once and takes no token.
 */
export const MAX_TOKEN_WAIT_MS = 60_000;

/** Takes a token from every window of the source and waits for the slowest; false, taking nothing, when that wait would pass
 *  MAX_TOKEN_WAIT_MS. */
async function takeToken(source: SourceName, sleep: (ms: number) => Promise<void>): Promise<boolean> {
  const windows = LIMITS[source];
  if (!windows) return true;
  const now = Date.now();
  // Each window gives up a token now; one that goes below zero holds the call until its refill pays the debt back, so calls
  // waiting together are spaced out rather than all sent at the same moment. The call waits for the slowest window.
  let waitMs = 0;
  const next = windows.map((w, i) => {
    const b = buckets.get(`${source}:${i}`) ?? { tokens: w.max, updatedAt: now };
    const tokens = Math.min(w.max, b.tokens + ((now - b.updatedAt) / w.windowMs) * w.max) - 1;
    if (tokens < 0) waitMs = Math.max(waitMs, Math.ceil((-tokens / w.max) * w.windowMs));
    return { tokens, updatedAt: now };
  });
  if (waitMs > MAX_TOKEN_WAIT_MS) return false; // nothing written: the token stays in every window
  next.forEach((b, i) => buckets.set(`${source}:${i}`, b));
  if (waitMs > 0) await sleep(waitMs);
  return true;
}

/** The wait a 429 with no usable Retry-After gets: retrying at once only meets the same limit (quality review 14). */
export const DEFAULT_RETRY_SEC = 5;

/** Retry-After as seconds, or as an HTTP date (seconds until then); DEFAULT_RETRY_SEC, `asked: false`, when it is absent or unreadable. */
function retryAfter(res: Response): { sec: number; asked: boolean } {
  const h = res.headers.get("Retry-After")?.trim();
  if (!h) return { sec: DEFAULT_RETRY_SEC, asked: false };
  if (/^\d+$/.test(h)) return { sec: Number(h), asked: true };
  const at = Date.parse(h);
  return Number.isFinite(at) ? { sec: Math.max(0, Math.ceil((at - Date.now()) / 1000)), asked: true } : { sec: DEFAULT_RETRY_SEC, asked: false };
}

type Got = { res: Response; body?: { ok: true; value: unknown } | { ok: false } } | "timeout" | "network";

/**
 * One request, its body read under the same deadline (quality review 1): a source that sends its headers and then stalls the body
 * is a timeout, not a read that never ends. A body that is not read (an error status) is cancelled so the connection is freed.
 */
async function attempt(
  source: SourceName, url: URL, init: RequestInit, timeoutMs: number, doFetch: typeof fetch,
): Promise<Got> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const aborted = new Promise<never>((_, reject) => ctl.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true }));
  aborted.catch(() => {}); // only ever raced
  let res: Response | undefined;
  try {
    res = await Promise.race([doFetch(url, { ...init, signal: ctl.signal }), aborted]);
    if (!res.ok) {
      res.body?.cancel().catch(() => {});
      return { res };
    }
    try {
      return { res, body: { ok: true, value: await Promise.race([res.json(), aborted]) } };
    } catch {
      if (ctl.signal.aborted) throw new DOMException("aborted", "AbortError");
      return { res, body: { ok: false } };
    }
  } catch (e) {
    if (ctl.signal.aborted) res?.body?.cancel().catch(() => {});
    return ctl.signal.aborted || (e instanceof Error && e.name === "AbortError") ? "timeout" : "network";
  } finally {
    clearTimeout(timer);
  }
}

/**
 * GET one URL as JSON. On success the single row is the parsed body, unless the body has an empty `results` array, which is
 * "none". A 429 pauses the source (see `gate`) for its Retry-After, up to MAX_RETRY_WAIT_SEC, and is tried again twice; a
 * timeout, dropped connection or 5xx is tried again twice after 1 s and 3 s.
 */
export async function getJson(
  source: SourceName, url: URL, init: RequestInit, opts: GetJsonOpts = {},
): Promise<SourceResult<unknown>> {
  const { timeoutMs = 20_000, fetchImpl = fetch, sleepImpl = realSleep, list = false } = opts;
  let limited = 0;
  let failed = 0;
  for (;;) {
    await gate(source, sleepImpl);
    // Our own limit, not the source's answer: no retryAfterSec or httpStatus, so nothing says the source asked for a wait.
    if (!(await takeToken(source, sleepImpl))) return { status: "could_not_check", source, reason: "rate_limited" };
    const got = await attempt(source, url, init, timeoutMs, fetchImpl);
    const res = typeof got === "string" ? got : got.res;
    if (res === "timeout" || res === "network" || res.status >= 500) {
      const wait = BACKOFF_MS[failed++];
      if (wait === undefined) {
        if (res === "timeout") return { status: "could_not_check", source, reason: "timeout" };
        return { status: "could_not_check", source, reason: "server_error", ...(res === "network" ? {} : { httpStatus: res.status }) };
      }
      await sleepImpl(wait);
      continue;
    }
    if (res.status === 429) {
      const { sec: wait, asked } = retryAfter(res);
      if (limited++ >= MAX_429_RETRIES || wait > MAX_RETRY_WAIT_SEC) {
        return { status: "could_not_check", source, reason: "rate_limited", httpStatus: 429, retryAfterSec: wait };
      }
      pause(source, wait, asked);
      continue;
    }
    if (!res.ok) return { status: "could_not_check", source, reason: "bad_request", httpStatus: res.status };
    const read = typeof got === "string" ? undefined : got.body;
    if (!read?.ok) return { status: "could_not_check", source, reason: "server_error", httpStatus: res.status };
    const body = read.value;
    const fetchedAt = new Date().toISOString();
    const results = (body as { results?: unknown } | null)?.results;
    if (list && !Array.isArray(results)) {
      return { status: "could_not_check", source, reason: "server_error", httpStatus: res.status };
    }
    if (Array.isArray(results) && results.length === 0) return { status: "none", fetchedAt };
    return { status: "ok", rows: [body], fetchedAt };
  }
}
