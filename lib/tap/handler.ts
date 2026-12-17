// POST /api/tap as a plain function of a Request and its dependencies, so tests run it with a fake model and an in-memory database.
import type { ToolSources } from "@/lib/agent/tools";
import { json, ndjson, NOT_SAVED } from "@/lib/ask/handler";
import type { Db } from "@/lib/db/client";
import { guestId, networkFor, type CookieReader } from "@/lib/limits/guest";
import { easternDay } from "@/lib/limits/spend";
import { parseTapBody } from "./body";
import { tap, type TapChat } from "./run";
import { recorded } from "@/lib/share/log";

export type TapDeps = { db: Db; cookies: CookieReader; chat: TapChat; sources?: ToolSources };

export async function handleTap(req: Request, deps: TapDeps): Promise<Response> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json(400, "Invalid request. The body must be JSON.");
  }
  const parsed = parseTapBody(raw);
  if (!parsed.ok) return json(400, parsed.message);
  const guest = guestId(deps.cookies);
  const cookie: HeadersInit = guest.setCookie ? { "set-cookie": guest.setCookie } : {};
  const abort = new AbortController();
  const started = await tap(parsed.body, { db: deps.db, who: { kind: "guest", id: guest.id, network: networkFor(deps.cookies, req.headers, easternDay()) }, chat: deps.chat, sources: deps.sources, signal: abort.signal });
  if (started.status === "not_found") return json(404, "No such investigation.", cookie);
  if (started.status === "bad_node") return json(400, NOT_SAVED, cookie);
  const b = parsed.body;
  const events = recorded(started.events, deps.db, { investigationId: b.investigationId, kind: "tap", nodeId: b.nodeId, person: b.person });
  return new Response(ndjson(events, abort), {
    status: 200,
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", ...cookie },
  });
}
