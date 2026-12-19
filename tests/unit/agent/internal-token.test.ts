import { afterEach, describe, expect, it, vi } from "vitest";
import { internalToken } from "@/lib/ask/internal-token";

const req = (token?: string) => new Request("http://x/eve/v1/session", { headers: token === undefined ? {} : { "x-internal-token": token } });
afterEach(() => vi.unstubAllEnvs());

describe("internalToken AuthFn", () => {
  it("accepts the right token as a service principal", async () => {
    vi.stubEnv("EVE_INTERNAL_TOKEN", "right-token");
    expect(await internalToken()(req("right-token"))).toMatchObject({ authenticator: "internal-token", principalType: "service" });
  });
  it.each([["missing", undefined], ["wrong", "wrong-token!"], ["short", "x"], ["empty", ""]])("skips a %s token", async (_n, t) => {
    vi.stubEnv("EVE_INTERNAL_TOKEN", "right-token");
    expect(await internalToken()(req(t))).toBeNull();
  });
  it("fails closed when the env var is unset or empty, even for an empty header", async () => {
    vi.stubEnv("EVE_INTERNAL_TOKEN", "");
    expect(await internalToken()(req(""))).toBeNull();
    expect(await internalToken()(req("anything"))).toBeNull();
  });
});
