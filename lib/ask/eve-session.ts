// The real session: a server-to-server turn on the eve agent running beside Next, authenticated with the internal token
// (proxy.ts refuses /eve/* without it). The token is read here and sent as a header only; it is never logged or returned.
import { Client } from "eve/client";
import { replyText } from "./eve-events";
import { buildMessage } from "./message";
import type { SessionFn } from "./session";
import { usableSecret } from "@/lib/env";

// Vercel Deployment Protection answers this server's call to its own URL with 401. The project's automation bypass secret
// (a Vercel system env var) gets it through, sent only over https to a host Vercel's server env names as this deployment's,
// never to a host taken from the request alone. Never logged; the client never redirects, so it cannot be forwarded.
export function bypassHeader(origin: string, env: Record<string, string | undefined> = process.env): Record<string, string> {
  const secret = env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (!secret) return {};
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return {};
  }
  const own = [env.VERCEL_URL, env.VERCEL_BRANCH_URL].filter((h): h is string => !!h);
  return url.protocol === "https:" && own.includes(url.host) ? { "x-vercel-protection-bypass": secret } : {};
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const originOf = (u: string): string | null => {
  try {
    const url = new URL(u);
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
};

/**
 * Where the agent runs, so where the internal token may go (final review, Minor 5): EVE_AGENT_ORIGIN when set; on Vercel this
 * deployment's own URL; otherwise the request's origin only when it is loopback (next start, e2e). Never a Host from the request
 * alone: null, and the session refuses to start.
 */
export function agentOrigin(requestUrl: string, env: Record<string, string | undefined> = process.env): string | null {
  if (env.EVE_AGENT_ORIGIN) return originOf(env.EVE_AGENT_ORIGIN);
  if (env.VERCEL_URL) return originOf(`https://${env.VERCEL_URL}`);
  const own = originOf(requestUrl);
  return own !== null && LOOPBACK.has(new URL(own).hostname) ? own : null;
}

export function eveSession(origin: string | null, token: string | undefined = usableSecret("EVE_INTERNAL_TOKEN")): SessionFn {
  return async function* (req) {
    if (!token) throw new Error("EVE_INTERNAL_TOKEN is not set, or shorter than 32 characters");
    if (origin === null) throw new Error("The agent's origin is not configured: set EVE_AGENT_ORIGIN");
    const client = new Client({ baseUrl: origin, headers: { "x-internal-token": token, ...bypassHeader(origin) } });
    const { session, delivery } = await client.sessions.create({ message: buildMessage(req) });
    const cancel = () => void session.cancel().catch(() => undefined);
    if (req.signal.aborted) return void cancel(); // the browser left while the session was being created
    req.signal.addEventListener("abort", cancel, { once: true });
    try {
      yield* replyText(delivery.stream(), req.onHunts, req.onActivity, req.onBill, req.onUsage);
    } catch (e) {
      cancel(); // a turn paused at its usage cap would otherwise stay open waiting for an answer
      throw e;
    }
  };
}
