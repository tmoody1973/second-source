import { afterEach, describe, expect, it, vi } from "vitest";
import { guestId } from "@/lib/limits/guest";

const UUID = "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a11";
const jar = (value?: string) => ({ get: (name: string) => (name === "ss_guest" && value !== undefined ? { value } : undefined) });
afterEach(() => vi.unstubAllEnvs());

describe("guestId", () => {
  it("keeps a valid ss_guest cookie and sets nothing", () => {
    expect(guestId(jar(UUID))).toEqual({ id: UUID });
  });

  it("lowercases an accepted uppercase UUID and mints no new cookie", () => {
    expect(guestId(jar(UUID.toUpperCase()))).toEqual({ id: UUID });
  });

  it("mints a UUID and a cookie when there is none", () => {
    const g = guestId(jar());
    expect(g.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(g.setCookie).toContain(`ss_guest=${g.id}`);
  });

  it.each(["", "not-a-uuid", "guest:*", "*", `${UUID}; Path=/x`, UUID.toUpperCase().replace(/-/g, "")])("replaces an invalid cookie value %j with a new UUID", (bad) => {
    const g = guestId(jar(bad));
    expect(g.id).not.toBe(bad);
    expect(g.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(g.setCookie).toBeDefined();
  });

  it("the cookie is HttpOnly, SameSite=Lax, Path=/, one year, and not Secure outside production", () => {
    vi.stubEnv("NODE_ENV", "test");
    const c = guestId(jar()).setCookie ?? "";
    expect(c).toContain("HttpOnly");
    expect(c).toContain("SameSite=Lax");
    expect(c).toContain("Path=/");
    expect(c).toContain("Max-Age=31536000");
    expect(c).not.toContain("Secure");
  });

  it("adds Secure in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(guestId(jar()).setCookie).toContain("Secure");
  });

  it("two new guests get two different ids", () => {
    expect(guestId(jar()).id).not.toBe(guestId(jar()).id);
  });
});
