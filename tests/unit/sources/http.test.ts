import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getJson, onWait, redactUrl, resetHttpState } from "@/lib/sources/http";

const url = new URL("https://lda.gov/api/v1/filings/");
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const noSleep = async () => {};

describe("getJson", () => {
  beforeEach(() => resetHttpState());

  it("retries once after a 429 and returns ok", async () => {
    const replies = [json({}, 429, { "Retry-After": "0" }), json({ results: [{ a: 1 }] })];
    const r = await getJson("lda", url, {}, { fetchImpl: async () => replies.shift()!, sleepImpl: noSleep });
    expect(r.status).toBe("ok");
  });

  it("gives up after three 429s and names the source", async () => {
    const r = await getJson("lda", url, {}, {
      fetchImpl: async () => json({}, 429, { "Retry-After": "2" }),
      sleepImpl: noSleep,
    });
    expect(r).toMatchObject({ status: "could_not_check", source: "lda", reason: "rate_limited", httpStatus: 429, retryAfterSec: 2 });
  });

  it("maps a 504 to server_error after two retries with a growing wait", async () => {
    let calls = 0;
    const waits: number[] = [];
    const r = await getJson("fec", url, {}, { fetchImpl: async () => (calls++, json({}, 504)), sleepImpl: async (ms) => void waits.push(ms) });
    expect(r).toMatchObject({ status: "could_not_check", source: "fec", reason: "server_error", httpStatus: 504 });
    expect(calls).toBe(3);
    expect(waits).toEqual([1000, 3000]);
  });

  it("answers after a 502 when the retry succeeds", async () => {
    const replies = [json({}, 502), json({ results: [{ a: 1 }] })];
    const r = await getJson("lda", url, {}, { fetchImpl: async () => replies.shift()!, sleepImpl: noSleep });
    expect(r.status).toBe("ok");
  });

  it("honors Retry-After up to 60 seconds, and says so to whoever listens", async () => {
    const heard: number[] = [];
    const off = onWait("lda", (s) => heard.push(s));
    const waits: number[] = [];
    const replies = [json({}, 429, { "Retry-After": "46" }), json({ results: [{ a: 1 }] })];
    const r = await getJson("lda", url, {}, { fetchImpl: async () => replies.shift()!, sleepImpl: async (ms) => void waits.push(ms) });
    off();
    expect(r.status).toBe("ok");
    expect(heard).toEqual([46]);
    expect(waits.some((ms) => ms > 45_000 && ms <= 46_000)).toBe(true);
  });

  it("does not hold a page for a wait past 60 seconds", async () => {
    let calls = 0;
    const r = await getJson("lda", url, {}, { fetchImpl: async () => (calls++, json({}, 429, { "Retry-After": "90" })), sleepImpl: noSleep });
    expect(r).toMatchObject({ status: "could_not_check", reason: "rate_limited", retryAfterSec: 90 });
    expect(calls).toBe(1);
  });

  it("one 429 pauses every other request to the same source until the wait is over", async () => {
    const waits: number[] = [];
    const sleepImpl = async (ms: number) => void waits.push(ms);
    const first = [json({}, 429, { "Retry-After": "30" }), json({ results: [{ a: 1 }] })];
    await getJson("lda", url, {}, { fetchImpl: async () => first.shift()!, sleepImpl });
    waits.length = 0;
    // Another page asked right after: it waits out what is left of the 30 s before it is sent.
    await getJson("lda", url, {}, { fetchImpl: async () => json({ results: [{ a: 1 }] }), sleepImpl });
    expect(waits.some((ms) => ms > 25_000)).toBe(true);
    // Another source is not held.
    waits.length = 0;
    await getJson("fec", url, {}, { fetchImpl: async () => json({ results: [{ a: 1 }] }), sleepImpl });
    expect(waits.filter((ms) => ms > 1000)).toEqual([]);
  });

  it("maps a 422 to bad_request", async () => {
    const r = await getJson("fec", url, {}, { fetchImpl: async () => json({}, 422) });
    expect(r).toMatchObject({ status: "could_not_check", reason: "bad_request", httpStatus: 422 });
  });

  it("returns none for an empty results array", async () => {
    const r = await getJson("lda", url, {}, { fetchImpl: async () => json({ count: 0, results: [] }) });
    expect(r.status).toBe("none");
  });

  it("treats a 200 without a results array as server_error in list mode", async () => {
    const r = await getJson("lda", url, {}, { list: true, fetchImpl: async () => json({ detail: "x" }) });
    expect(r).toMatchObject({ status: "could_not_check", source: "lda", reason: "server_error", httpStatus: 200 });
    const ok = await getJson("lda", url, {}, { list: true, fetchImpl: async () => json({ results: [] }) });
    expect(ok.status).toBe("none");
  });

  it("returns timeout when the request is aborted after timeoutMs", async () => {
    const hang: typeof fetch = (_u, init) =>
      new Promise((_res, rej) => {
        init?.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")));
      });
    let calls = 0;
    const counted: typeof fetch = (u, init) => (calls++, hang(u, init));
    const r = await getJson("lda", url, {}, { fetchImpl: counted, timeoutMs: 20, sleepImpl: noSleep });
    expect(r).toMatchObject({ status: "could_not_check", source: "lda", reason: "timeout" });
    expect(calls).toBe(3);
  });

  it("a body that stalls after the headers ends as a timeout: the deadline covers reading the body too (quality review 1)", async () => {
    let calls = 0;
    const stalled: typeof fetch = async () => (calls++, new Response(new ReadableStream({ start: () => {} }), { status: 200 }));
    const r = await getJson("lda", url, {}, { fetchImpl: stalled, timeoutMs: 20, sleepImpl: noSleep });
    expect(r).toMatchObject({ status: "could_not_check", source: "lda", reason: "timeout" });
    expect(calls).toBe(3);
  });

  it("a 429 with no Retry-After waits a default backoff before it is tried again, not at once (quality review 14)", async () => {
    const waits: number[] = [];
    const replies = [json({}, 429), json({ results: [{ a: 1 }] })];
    const r = await getJson("lda", url, {}, { fetchImpl: async () => replies.shift()!, sleepImpl: async (ms) => void waits.push(ms) });
    expect(r.status).toBe("ok");
    expect(waits.some((ms) => ms >= 4_000 && ms <= 5_000)).toBe(true);
  });

  it("a Retry-After given as an HTTP date is read as the seconds until then", async () => {
    const heard: number[] = [];
    const off = onWait("lda", (s) => heard.push(s));
    const when = new Date(Date.now() + 20_000).toUTCString();
    const replies = [json({}, 429, { "Retry-After": when }), json({ results: [{ a: 1 }] })];
    await getJson("lda", url, {}, { fetchImpl: async () => replies.shift()!, sleepImpl: noSleep });
    off();
    expect(heard[0]).toBeGreaterThanOrEqual(18);
    expect(heard[0]).toBeLessThanOrEqual(21);
  });
});

describe("onWait says whether the source asked", () => {
  beforeEach(() => resetHttpState());
  it("asked is true from a Retry-After header and false from our own default", async () => {
    const heard: [number, boolean][] = [];
    const off = onWait("lda", (s, asked) => heard.push([s, asked]));
    const a = [json({}, 429, { "Retry-After": "7" }), json({ results: [{ a: 1 }] })];
    await getJson("lda", url, {}, { fetchImpl: async () => a.shift()!, sleepImpl: noSleep });
    resetHttpState();
    const b = [json({}, 429), json({ results: [{ a: 1 }] })];
    await getJson("lda", url, {}, { fetchImpl: async () => b.shift()!, sleepImpl: noSleep });
    off();
    expect(heard).toEqual([[7, true], [5, false]]);
  });

  it("a new subscriber hears a pause already running at once, with the seconds left, rounded up", async () => {
    const replies = [json({}, 429, { "Retry-After": "30" }), json({ results: [{ a: 1 }] })];
    await getJson("lda", url, {}, { fetchImpl: async () => replies.shift()!, sleepImpl: noSleep });
    const heard: [number, boolean][] = [];
    const off = onWait("lda", (s, asked) => heard.push([s, asked]));
    off();
    expect(heard).toHaveLength(1);
    expect(heard[0]?.[0]).toBeGreaterThan(28);
    expect(heard[0]?.[0]).toBeLessThanOrEqual(30);
    expect(heard[0]?.[1]).toBe(true);
  });

  it("a new subscriber hears nothing when no pause is running, or for another source", async () => {
    const heard: number[] = [];
    onWait("lda", (s) => heard.push(s))();
    const replies = [json({}, 429, { "Retry-After": "30" }), json({ results: [{ a: 1 }] })];
    await getJson("lda", url, {}, { fetchImpl: async () => replies.shift()!, sleepImpl: noSleep });
    onWait("fec", (s) => heard.push(s))();
    expect(heard).toEqual([]);
  });
});

describe("redactUrl", () => {
  it("hides the api_key value", () => {
    const out = redactUrl(new URL("https://api.open.fec.gov/v1/x?api_key=abc&q=1"));
    expect(out).toContain("api_key=REDACTED");
    expect(out).not.toContain("abc");
    expect(out).toContain("q=1");
  });
});

describe("the FEC limiter (decision 054)", () => {
  beforeEach(() => resetHttpState());
  afterEach(() => vi.useRealTimers());

  // The clock moves only when the limiter sleeps, so the waits it asks for are the whole story.
  const run = async (calls: number) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-18T12:00:00Z"));
    const waits: number[] = [];
    const sleepImpl = async (ms: number) => {
      waits.push(ms);
      vi.setSystemTime(Date.now() + ms);
    };
    for (let i = 0; i < calls; i++) await getJson("fec", url, {}, { fetchImpl: async () => json({ results: [{ a: 1 }] }), sleepImpl });
    return { waits, elapsedMs: waits.reduce((s, ms) => s + ms, 0) };
  };

  it("keeps 60 a minute: the 61st call in a minute waits about a second", async () => {
    const { waits } = await run(61);
    expect(waits.length).toBe(1);
    expect(waits[0]).toBeGreaterThan(900);
    expect(waits[0]).toBeLessThanOrEqual(1000);
  });

  it("also keeps 1,000 an hour: 1,500 calls take longer than the minute bucket alone would allow", async () => {
    const { waits, elapsedMs } = await run(1500);
    // The minute bucket alone: 60 at once, then one a second, about 1,440 s. The hour bucket (1,000, refilling one every 3.6 s)
    // runs dry near the 1,360th call; from then on each call waits about 3.6 s, so the run takes about 1,800 s.
    expect(Math.max(...waits)).toBeGreaterThan(3000);
    expect(elapsedMs).toBeGreaterThan(1_700_000);
  });
});

describe("the limiter's wait has a bound (final review Important 1)", () => {
  beforeEach(() => resetHttpState());
  afterEach(() => vi.useRealTimers());

  it("a call whose token wait would pass 60 s is could not check, rate_limited, at once: no sleep, no request, and its token is given back", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-18T12:00:00Z"));
    const waits: number[] = [];
    let fetched = 0;
    // A sleep that never ends on its own: a call that sleeps stays pending, so only the refused ones settle here.
    const sleepImpl = (ms: number) => {
      waits.push(ms);
      return new Promise<void>(() => {});
    };
    const fetchImpl = async () => {
      fetched++;
      return json({ results: [{ a: 1 }] });
    };
    // 60 calls take the minute's tokens; the next 60 owe up to 60 s; the 121st and after would owe more than 60 s.
    const calls = Array.from({ length: 130 }, () => getJson("fec", url, {}, { fetchImpl, sleepImpl }));
    const settled = await Promise.all(calls.slice(120));
    await new Promise((r) => setImmediate(r));
    for (const r of settled) expect(r).toEqual({ status: "could_not_check", source: "fec", reason: "rate_limited" });
    expect(Math.max(...waits)).toBeLessThanOrEqual(60_000);
    expect(waits.length).toBe(60);
    expect(fetched).toBe(60);
    // The refused calls took nothing: once a minute has passed the 60 sleepers' debt is paid and a new call waits no more than
    // it would have with only those 120 sent.
    vi.setSystemTime(Date.now() + 60_000);
    const next: number[] = [];
    await getJson("fec", url, {}, { fetchImpl, sleepImpl: async (ms) => void next.push(ms) });
    expect(next).toEqual([1000]);
  });
});
