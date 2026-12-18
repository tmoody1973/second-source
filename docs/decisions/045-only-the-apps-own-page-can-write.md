# 045. Only the app's own page can write, and a network is the address Vercel saw

**Decision.** Every request that writes (POST and DELETE on `/api/*`, and the presenter's form at `/presenter`) passes one guard in `proxy.ts` (`lib/http/same-origin.ts`). It is refused with a plain 403, "this request did not come from Second Source's own page", unless:

- its body is JSON (`Content-Type: application/json`), which a page on another site cannot send without first asking the server's permission, and this server never gives it. The presenter's form is the one exception, and it must still come from the app's own page;
- the browser says it came from this site: `Sec-Fetch-Site: same-origin` when the browser sends that header, and an `Origin` that is the app's own address (the request's own host, the deployment's Vercel addresses, or `SITE_URL`). In development, any `localhost` page is allowed too.

A request with neither header did not come from a browser, so it is not a cross-site request; the daily caps meter it like any guest.

The network a guest is counted under is now read only from an address the platform set:

- **On Vercel** (`VERCEL=1`), the first entry of `x-forwarded-for`. Vercel's docs (Context7 `/websites/vercel`, request headers) say Vercel overwrites that header and does not pass on a client's value, to prevent spoofing. `x-vercel-forwarded-for`, which the app read first before, is no longer read: the docs call it identical but never say a client-sent one is overwritten.
- **Anywhere else** (a local `next start`, the e2e runs), no header is trusted, because the route cannot see the socket's address and `next start` keeps a client's `x-forwarded-for` if one is sent. Every request off Vercel counts as one network.

**Why this came up.** The security review of 2026-12-18 (I2 and M10). A page anywhere on the web could post plain text to `/api/ask` from each of its visitors' browsers: each visitor is a new guest on their own network, so the caps did not stop it, and each post could spend a first answer. Separately, a client could choose its own network by sending a header the app trusted.

**Options.**
1. *One guard in `proxy.ts` for every write route (chosen).* Cost: one more check on every API request; a route added later is covered without anyone remembering to.
2. *A check inside each route handler.* Cost: ten copies, and the next route added would likely miss it.
3. *Require a token the page fetches first (a CSRF token).* Cost: a new endpoint and a round trip before every answer, for the same protection the JSON rule already gives.

For the network: trust `x-vercel-forwarded-for` as before (cost: unproven against spoofing), read `x-forwarded-for` only on Vercel (chosen), or call `@vercel/functions`' `ipAddress()` (cost: a new dependency for the same header).

**What we chose and why.** Claude chose option 1 and the Vercel-only address, under Tarik's ruling for this fix wave (one shared guard on every POST and DELETE route, allowing the app's own origin and localhost in development). Tarik has the final say.

**What we gave up.**
- *Embedding.* Another site cannot call the API from its own page, even a friendly one.
- *Per-network caps off Vercel.* A self-hosted copy counts all its guests as one network; the person cap and the overall ceiling still apply. If the app is ever hosted elsewhere, read the address from that host's own trusted header.
- *A check we could not run here.* Whether Vercel really overwrites a spoofed `x-forwarded-for` is taken from its docs, not tested on a preview deployment.

**How we'll know if this was right.**
- `tests/unit/api/same-origin.test.ts`: every route file under `app/` that answers POST or DELETE is matched by the proxy and refuses a cross-site plain-text request with a 403; the app's own JSON request goes through.
- `tests/unit/limits/guest.test.ts`: on Vercel only `x-forwarded-for` counts; off Vercel no header changes the network.
- The workspace, demo-path, panel-tabs and first-view e2e runs pass against a production build with the guard on.
- On a preview deployment, a request sent with a made-up `x-forwarded-for` lands on the sender's real network.

**What actually happened.**
