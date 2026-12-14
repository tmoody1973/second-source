import { describe, expect, it } from "vitest";
import { getJson, redactUrl } from "@/lib/sources/http";

const url = new URL("https://lda.gov/api/v1/filings/");
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const noSleep = async () => {};

describe("getJson", () => {
  it("retries once after a 429 and returns ok", async () => {
    const replies = [json({}, 429, { "Retry-After": "0" }), json({ results: [{ a: 1 }] })];
    const r = await getJson("lda", url, {}, { fetchImpl: async () => replies.shift()!, sleepImpl: noSleep });
    expect(r.status).toBe("ok");
  });

  it("gives up after two 429s and names the source", async () => {
    const r = await getJson("lda", url, {}, {
      fetchImpl: async () => json({}, 429, { "Retry-After": "2" }),
      sleepImpl: noSleep,
    });
    expect(r).toMatchObject({ status: "could_not_check", source: "lda", reason: "rate_limited", httpStatus: 429, retryAfterSec: 2 });
  });

  it("maps a 504 to server_error", async () => {
    const r = await getJson("fec", url, {}, { fetchImpl: async () => json({}, 504), sleepImpl: noSleep });
    expect(r).toMatchObject({ status: "could_not_check", source: "fec", reason: "server_error", httpStatus: 504 });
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
    const r = await getJson("lda", url, {}, { fetchImpl: hang, timeoutMs: 20 });
    expect(r).toMatchObject({ status: "could_not_check", source: "lda", reason: "timeout" });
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
