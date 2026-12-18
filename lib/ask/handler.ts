// POST /api/ask as a plain function of a Request and its dependencies, so tests run it with a fake agent and an in-memory database.
import type { Db } from "@/lib/db/client";
import { guestId, networkFor, type CookieReader } from "@/lib/limits/guest";
import { easternDay } from "@/lib/limits/spend";
import type { RepairRequest } from "@/lib/model/autofix";
import { encodeEvent, type StreamEvent } from "@/lib/stream/events";
import { parseBody } from "./body";
import { ask } from "./run";
import { recorded } from "@/lib/share/log";
import type { ToolSources } from "@/lib/agent/tools";
import type { SessionFn } from "./session";
import type { BillLoader, BillStages } from "@/lib/bill/load";

export type HandlerDeps = { db: Db; cookies: CookieReader; session: SessionFn; panelSession: SessionFn; sources?: ToolSources; repair: (req: RepairRequest) => Promise<string>; loadBill?: BillLoader; billStages?: BillStages; recordsWaitMs?: number };

/** A box the server has not saved on this investigation's map (yet: a stream still drawing saves its boxes as it ends). Echoes nothing. */
export const NOT_SAVED = "That box is not saved on this map yet. Try again once the map finishes drawing.";

export const json = (status: number, error: string, extra: HeadersInit = {}): Response =>
  new Response(JSON.stringify({ error }), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...extra } });

/** One JSON line per event, pulled as the browser reads; if the browser leaves, the pipeline is closed. */
export function ndjson(events: AsyncGenerator<StreamEvent>, abort: AbortController): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      const n = await events.next();
      if (n.done) c.close();
      else c.enqueue(enc.encode(encodeEvent(n.value)));
    },
    async cancel() {
      abort.abort();
      await events.return(undefined);
    },
  });
}

export async function handleAsk(req: Request, deps: HandlerDeps): Promise<Response> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json(400, "Invalid request. The body must be JSON.");
  }
  const parsed = parseBody(raw);
  if (!parsed.ok) return json(400, parsed.message);
  const guest = guestId(deps.cookies);
  const abort = new AbortController();
  const started = await ask(parsed.body, { db: deps.db, who: { kind: "guest", id: guest.id, network: networkFor(deps.cookies, req.headers, easternDay()) }, session: deps.session, panelSession: deps.panelSession, sources: deps.sources, repair: deps.repair, signal: abort.signal, loadBill: deps.loadBill, billStages: deps.billStages, recordsWaitMs: deps.recordsWaitMs });
  const cookie: HeadersInit = guest.setCookie ? { "set-cookie": guest.setCookie } : {};
  if (started.status === "not_found") return json(404, "No such investigation.", cookie);
  if (started.status === "bad_node") return json(400, NOT_SAVED, cookie);
  const investigationId = started.investigationId ?? parsed.body.investigationId ?? null;
  const b = parsed.body;
  // What the browser is sent is saved as the stream ends, for a reload or a shared link (shares wave).
  const events = investigationId === null ? started.events : recorded(started.events, deps.db, { investigationId, kind: b.kind === "first_answer" ? "first" : "panel", nodeId: b.nodeId ?? null, person: b.person });
  return new Response(ndjson(events, abort), {
    status: 200,
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      ...(started.investigationId ? { "x-investigation-id": started.investigationId } : {}),
      ...cookie,
    },
  });
}
