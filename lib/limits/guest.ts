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
