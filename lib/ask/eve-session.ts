// The real session: a server-to-server turn on the eve agent running beside Next, authenticated with the internal token
// (proxy.ts refuses /eve/* without it). The token is read here and sent as a header only; it is never logged or returned.
import { Client } from "eve/client";
import { replyText } from "./eve-events";
import { buildMessage } from "./message";
import type { SessionFn } from "./session";

export function eveSession(origin: string, token: string | undefined = process.env.EVE_INTERNAL_TOKEN): SessionFn {
  return async function* (req) {
    if (!token) throw new Error("EVE_INTERNAL_TOKEN is not set");
    const client = new Client({ baseUrl: origin, headers: { "x-internal-token": token } });
    const { session, delivery } = await client.sessions.create({ message: buildMessage(req) });
    req.onSession(delivery.sessionId);
    req.signal.addEventListener("abort", () => void session.cancel().catch(() => undefined), { once: true });
    yield* replyText(delivery.stream());
  };
}
