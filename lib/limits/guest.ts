import { createHash } from "node:crypto";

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
  return `net:${createHash("sha256").update(`${day}|${ip}`).digest("hex").slice(0, 16)}`;
}
