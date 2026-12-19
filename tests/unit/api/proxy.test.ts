import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { config, proxy } from "@/proxy";

const req = (headers: Record<string, string> = {}) => new NextRequest("http://localhost/eve/v1/session", { method: "POST", headers });
afterEach(() => vi.unstubAllEnvs());

describe("proxy: a dev-time guard on /eve/* (production auth is agent/channels/eve.ts)", () => {
  // Fix wave 1 (I2): the same file also guards every route that writes (tests/unit/api/same-origin.test.ts).
  it("matches the agent's routes, plus the write routes the same-origin guard covers", () => expect(config.matcher).toEqual(["/eve/:path*", "/api/:path*", "/presenter"]));

  it("a short token is refused in production: fail closed (security review M1)", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EVE_INTERNAL_TOKEN", "right-token");
    expect(proxy(req({ "x-internal-token": "right-token" })).status).toBe(403);
    vi.stubEnv("EVE_INTERNAL_TOKEN", "r".repeat(32));
    expect(proxy(req({ "x-internal-token": "r".repeat(32) })).status).toBe(200);
  });

  it("403 without the header", () => {
    vi.stubEnv("EVE_INTERNAL_TOKEN", "right-token");
    expect(proxy(req()).status).toBe(403);
  });
  it("403 with the wrong token, including one of a different length", () => {
    vi.stubEnv("EVE_INTERNAL_TOKEN", "right-token");
    expect(proxy(req({ "x-internal-token": "wrong-token!" })).status).toBe(403);
    expect(proxy(req({ "x-internal-token": "x" })).status).toBe(403);
  });
  it("passes through with the right token", () => {
    vi.stubEnv("EVE_INTERNAL_TOKEN", "right-token");
    const res = proxy(req({ "x-internal-token": "right-token" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });
  it("fails closed: with no token configured every request is refused, even an empty header", () => {
    vi.stubEnv("EVE_INTERNAL_TOKEN", "");
    expect(proxy(req({ "x-internal-token": "" })).status).toBe(403);
    expect(proxy(req({ "x-internal-token": "anything" })).status).toBe(403);
  });
  it("never echoes the token", async () => {
    vi.stubEnv("EVE_INTERNAL_TOKEN", "right-token");
    expect(await proxy(req({ "x-internal-token": "wrong" })).text()).not.toContain("right-token");
  });
});
