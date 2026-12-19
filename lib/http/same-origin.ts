// One guard for every route that writes (security review I2). A page on another site could otherwise POST text/plain to /api/ask
// (a CORS "simple request", sent with no preflight) and spend from each of its visitors' networks. Refused unless:
// - the body is JSON (Content-Type application/json): a cross-site page cannot send that without a preflight, which fails here
//   since no route answers CORS. The presenter's form is the one exception, and it must come from the app's own page;
// - the browser says the request came from this origin: Sec-Fetch-Site same-origin when sent, and an Origin that is the app's own.
// A request with neither header is not a browser's, so it is not a cross-site request; the caps meter it like any guest.

const WRITES = new Set(["POST", "DELETE", "PUT", "PATCH"]);
export const CROSS_SITE_MESSAGE = "Refused: this request did not come from Second Source's own page.";

const refused = (): Response =>
  new Response(JSON.stringify({ error: CROSS_SITE_MESSAGE }), { status: 403, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** The origins that are this app: the request's own (its Host), the deployment's Vercel hosts, SITE_URL. */
function ownOrigins(req: Request, env: Record<string, string | undefined>): Set<string> {
  const own = new Set([new URL(req.url).origin]);
  for (const host of [env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL]) if (host) own.add(`https://${host}`);
  if (env.SITE_URL) {
    try {
      own.add(new URL(env.SITE_URL).origin);
    } catch {
      // a malformed SITE_URL adds nothing
    }
  }
  return own;
}

const localhost = (origin: string): boolean => {
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname);
  } catch {
    return false;
  }
};

/** A 403 for a write that did not come from the app's own page; null to let it through. `form`: the presenter's form post. */
export function crossSiteRefusal(req: Request, o: { form?: boolean } = {}, env: Record<string, string | undefined> = process.env): Response | null {
  if (!WRITES.has(req.method)) return null;
  const type = (req.headers.get("content-type") ?? "").toLowerCase();
  const typeOk = type.startsWith("application/json") || (o.form === true && type.startsWith("application/x-www-form-urlencoded"));
  if (!typeOk) return refused();
  const site = req.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return refused();
  const origin = req.headers.get("origin");
  if (origin === null) return null;
  if (ownOrigins(req, env).has(origin)) return null;
  if (env.NODE_ENV === "development" && localhost(origin)) return null;
  return refused();
}
