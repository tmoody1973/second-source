import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

const COOKIE = "ss_guest";
const ONE_YEAR_SECONDS = 31_536_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The part of Next's cookie store this needs, so tests and route handlers can both pass one. */
export type CookieReader = { get(name: string): { value: string } | undefined };

/** The guest's id: the ss_guest cookie if it holds a UUID, else a new random one with the cookie to set. */
export function guestId(cookies: CookieReader): { id: string; setCookie?: string } {
  const existing = cookies.get(COOKIE)?.value;
  if (existing !== undefined && UUID.test(existing)) return { id: existing.toLowerCase() };
  const id = crypto.randomUUID();
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return { id, setCookie: `${COOKIE}=${id}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; HttpOnly; SameSite=Lax${secure}` };
}

/**
 * The client's network as a daily key: Vercel's x-vercel-forwarded-for (Vercel sets it and overwrites x-forwarded-for, so a
 * client cannot choose it there), else the first x-forwarded-for entry. Hashed with the day: the address itself is never stored.
 * ponytail: a day-salted sha256 of an IPv4 address can be brute-forced; use a secret salt if these rows ever leave the database.
 */
export function networkOf(headers: Headers, day: string): string {
  const ip = (headers.get("x-vercel-forwarded-for") ?? headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || "unknown";
  return `net:${createHash("sha256").update(`${day}|${networkPart(ip)}`).digest("hex").slice(0, 16)}`;
}

/**
 * The part of an address one client holds (security review I1): an IPv4 address exactly, an IPv6 address by its /64, since
 * one cloud VM is handed a whole /64. "::ffff:1.2.3.4" is the IPv4 address. Anything else is kept as given.
 */
export function networkPart(raw: string): string {
  const ip = raw.replace(/^\[|\]$/g, "").split("%")[0]!.toLowerCase();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip);
  if (mapped && isIP(mapped[1]!) === 4) return mapped[1]!;
  if (isIP(ip) !== 6) return ip;
  const [head = "", tail] = ip.split("::");
  const left = head === "" ? [] : head.split(":");
  const right = tail === undefined || tail === "" ? [] : tail.split(":");
  // A trailing dotted IPv4 part fills two groups.
  const groups = (xs: string[]) => xs.reduce((n, x) => n + (x.includes(".") ? 2 : 1), 0);
  const full = [...left, ...Array<string>(tail === undefined ? 0 : 8 - groups(left) - groups(right)).fill("0"), ...right];
  return `${full.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}

// ---- The presenter (T30a) ----
// On venue wifi every guest shares one network's daily cap, so a demo could be locked out by the room. The owner sets
// PRESENTER_KEY (at least 32 random characters) and opens /presenter?key=<it> once in the demo browser: that browser gets a
// cookie which lifts the network cap only. Its person cap and the overall guest ceiling still apply.

const PRESENTER = "ss_presenter";
const MIN_KEY = 32;
const PRESENTER_DAYS = 7;

const digest = (key: string): string => createHash("sha256").update(`second-source-presenter|${key}`).digest("hex");
function same(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}
const usable = (key: string | undefined): key is string => key !== undefined && key.length >= MIN_KEY;

/** The Set-Cookie for a presenter whose key is right; null otherwise (no key set, a short one, or a wrong one). */
export function presenterCookie(given: string, key: string | undefined = process.env.PRESENTER_KEY): string | null {
  if (!usable(key) || !same(digest(given), digest(key))) return null;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${PRESENTER}=${digest(key)}; Path=/; Max-Age=${PRESENTER_DAYS * 86_400}; HttpOnly; SameSite=Lax${secure}`;
}

/** The network key a guest is charged under (networkOf), or none for the presenter's browser. */
export function networkFor(cookies: CookieReader, headers: Headers, day: string, key: string | undefined = process.env.PRESENTER_KEY): string | undefined {
  const given = cookies.get(PRESENTER)?.value;
  if (usable(key) && given !== undefined && same(given, digest(key))) return undefined;
  return networkOf(headers, day);
}
