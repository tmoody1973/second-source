// Fix wave 1 (security review M1): a short EVE_INTERNAL_TOKEN or WEB_RESULT_SECRET is refused in production, so a weak value fails closed.
import { describe, expect, it } from "vitest";
import { shortSecrets, usableSecret } from "@/lib/env";

const LONG = "x".repeat(32);

describe("usableSecret", () => {
  it("gives a secret of 32 characters or more, in any environment", () => {
    expect(usableSecret("EVE_INTERNAL_TOKEN", { EVE_INTERNAL_TOKEN: LONG, NODE_ENV: "production" })).toBe(LONG);
  });
  it("refuses a short or missing secret in production", () => {
    expect(usableSecret("EVE_INTERNAL_TOKEN", { EVE_INTERNAL_TOKEN: "short", NODE_ENV: "production" })).toBeUndefined();
    expect(usableSecret("EVE_INTERNAL_TOKEN", { NODE_ENV: "production" })).toBeUndefined();
    expect(usableSecret("WEB_RESULT_SECRET", { WEB_RESULT_SECRET: "x".repeat(31) })).toBeUndefined(); // no NODE_ENV: production rules
  });
  it("allows a short one only in test and development", () => {
    expect(usableSecret("WEB_RESULT_SECRET", { WEB_RESULT_SECRET: "short", NODE_ENV: "test" })).toBe("short");
    expect(usableSecret("WEB_RESULT_SECRET", { WEB_RESULT_SECRET: "short", NODE_ENV: "development" })).toBe("short");
    expect(usableSecret("WEB_RESULT_SECRET", { WEB_RESULT_SECRET: "", NODE_ENV: "development" })).toBeUndefined();
  });
});

describe("shortSecrets", () => {
  it("names each set secret that is too short, never its value", () => {
    expect(shortSecrets({ EVE_INTERNAL_TOKEN: "abc", WEB_RESULT_SECRET: LONG })).toEqual(["EVE_INTERNAL_TOKEN"]);
    expect(shortSecrets({})).toEqual([]);
  });
});
