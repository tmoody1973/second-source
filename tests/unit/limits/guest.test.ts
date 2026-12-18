import { afterEach, describe, expect, it, vi } from "vitest";
import { chargedAs, guestId, networkOf, presenterCookie } from "@/lib/limits/guest";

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

// Fix wave 1 (security review M10): the address is read only from a header the platform sets. On Vercel that is x-forwarded-for,
// which Vercel overwrites to stop spoofing (Context7 /websites/vercel, request headers); anywhere else the route cannot read the
// socket address, so no client header is trusted and every request shares one network.
describe("networkOf", () => {
  const h = (o: Record<string, string>) => new Headers(o);
  const VERCEL = { VERCEL: "1" };
  const on = (o: Record<string, string>, day = "2026-12-17") => networkOf(h(o), day, VERCEL);
  it("on Vercel, reads the first x-forwarded-for entry and ignores every other address header", () => {
    expect(on({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" })).toBe(on({ "x-forwarded-for": "203.0.113.7" }));
    expect(on({ "x-forwarded-for": "203.0.113.7", "x-vercel-forwarded-for": "198.51.100.1", "x-real-ip": "198.51.100.2" })).toBe(on({ "x-forwarded-for": "203.0.113.7" }));
    expect(on({ "x-vercel-forwarded-for": "198.51.100.1" })).toBe(on({}));
  });
  it("off Vercel, never reads a client-sent header: every request is one network", () => {
    const local = networkOf(h({}), "2026-12-17", {});
    expect(networkOf(h({ "x-forwarded-for": "203.0.113.7" }), "2026-12-17", {})).toBe(local);
    expect(networkOf(h({ "x-vercel-forwarded-for": "198.51.100.1" }), "2026-12-17", {})).toBe(local);
    expect(local).toMatch(/^net:[0-9a-f]{16}$/);
  });
  it("is a hashed key, never the address itself, and changes with the day", () => {
    const k = on({ "x-forwarded-for": "203.0.113.7" });
    expect(k).toMatch(/^net:[0-9a-f]{16}$/);
    expect(k).not.toContain("203");
    expect(on({ "x-forwarded-for": "203.0.113.7" }, "2026-12-18")).not.toBe(k);
  });
  // Security review I1: one VM holds a whole IPv6 /64 (2^64 addresses), so a cap per exact address is no cap.
  it("an IPv6 address is keyed by its /64, however it is written; another /64 is another network", () => {
    const at = (ip: string) => on({ "x-forwarded-for": ip });
    const net = at("2001:db8:85a3:8d3:1319:8a2e:370:7348");
    expect(at("2001:db8:85a3:8d3::1")).toBe(net);
    expect(at("2001:0DB8:85A3:08D3:ffff:ffff:ffff:ffff")).toBe(net);
    expect(at("[2001:db8:85a3:8d3::2]")).toBe(net);
    expect(at("2001:db8:85a3:8d4::1")).not.toBe(net);
    expect(at("2001:db8::1")).toBe(at("2001:db8:0:0:ffff::9"));
  });
  it("an IPv4 address is keyed exactly, written plain or IPv4-mapped", () => {
    const at = (ip: string) => on({ "x-forwarded-for": ip });
    expect(at("203.0.113.7")).toBe(at("::ffff:203.0.113.7"));
    expect(at("203.0.113.7")).not.toBe(at("203.0.113.8"));
  });
  it("no address header on Vercel: one shared 'unknown' network, so a missing header never escapes the cap", () => {
    expect(on({})).toBe(on({}));
    expect(on({})).toMatch(/^net:/);
  });
});

// T30a: on venue wifi every guest shares one network's cap, so a demo could be locked out. A presenter key (env PRESENTER_KEY,
// unguessable) set once through /presenter gives this browser a cookie. Security review I3: that browser is charged on its own
// "presenter:*" row (lib/limits/spend.ts), never on its network, the overall guest ceiling or the web row.
describe("presenter", () => {
  const KEY = "k".repeat(40);
  const jarOf = (v?: string) => ({ get: (n: string) => (n === "ss_presenter" && v !== undefined ? { value: v } : undefined) });
  const headers = new Headers({ "x-forwarded-for": "203.0.113.7" });
  const net = { network: networkOf(headers, "2026-12-17") };

  it("a browser with the presenter cookie is charged as the presenter; any other browser by its network", () => {
    const cookie = presenterCookie(KEY, KEY);
    expect(cookie).not.toBeNull();
    const value = /ss_presenter=([^;]+)/.exec(cookie as string)?.[1];
    expect(value).toBeDefined();
    expect(value).not.toContain(KEY); // the key itself never sits in the cookie
    expect(cookie).toMatch(/HttpOnly/);
    expect(chargedAs(jarOf(value), headers, "2026-12-17", KEY)).toEqual({ presenter: true });
    expect(chargedAs(jarOf(), headers, "2026-12-17", KEY)).toEqual(net);
    expect(chargedAs(jarOf("forged"), headers, "2026-12-17", KEY)).toEqual(net);
  });

  it("a wrong key, a short key or no key set gives no cookie, and then no cookie counts", () => {
    expect(presenterCookie("wrong".repeat(8), KEY)).toBeNull();
    expect(presenterCookie("short", "short")).toBeNull();
    expect(presenterCookie(KEY, undefined)).toBeNull();
    const value = /ss_presenter=([^;]+)/.exec(presenterCookie(KEY, KEY) as string)?.[1];
    expect(chargedAs(jarOf(value), headers, "2026-12-17", undefined)).toEqual(net);
  });
});
