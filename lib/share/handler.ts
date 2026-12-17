// POST /api/share, DELETE /api/share/<id> and GET /api/investigations/<id>, as plain functions of a request and their
// dependencies, so tests run them on an in-memory database. Ownership is the guest cookie; anyone else gets the same 404.
import { z } from "zod";
import { json } from "@/lib/ask/handler";
import type { Db } from "@/lib/db/client";
import { guestId, networkFor, type CookieReader } from "@/lib/limits/guest";
import { charge, easternDay } from "@/lib/limits/spend";
import { readLog } from "./log";
import { createShare, deleteShare } from "./store";

export type ShareDeps = { db: Db; cookies: CookieReader };

const NOT_FOUND = "No such investigation.";
const shape = z.object({ investigationId: z.uuid() });
const UUID = z.uuid();

/** The guest who sent the request, or null when the request carried no guest cookie (so owns nothing). */
const ownerOf = (cookies: CookieReader): { owner: string; id: string } | null => {
  const g = guestId(cookies);
  return g.setCookie ? null : { owner: `guest:${g.id}`, id: g.id };
};

export async function handleShareCreate(req: Request, deps: ShareDeps): Promise<Response> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json(400, "Invalid request. The body must be JSON.");
  }
  const parsed = shape.safeParse(raw);
  if (!parsed.success) return json(400, "Invalid request. investigationId: invalid.");
  const who = ownerOf(deps.cookies);
  if (who === null) return json(404, NOT_FOUND);
  const { investigationId } = parsed.data;
  if ((await readLog(deps.db, who.owner, investigationId)) === null) return json(404, NOT_FOUND);
  // A link costs no model call: it counts one reply against the guest's and the network's daily caps, like a panel tool call.
  const paid = await charge(deps.db, { kind: "guest", id: who.id, network: networkFor(deps.cookies, req.headers, easternDay()) }, "tool");
  if (!paid.ok) return json(429, paid.message);
  const made = await createShare(deps.db, who.owner, investigationId);
  switch (made.status) {
    case "ok":
      return new Response(JSON.stringify({ id: made.id, path: `/s/${made.id}` }), { status: 201, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    case "not_found":
      return json(404, NOT_FOUND);
    case "empty":
      return json(409, "Nothing is on this map yet. Ask a question first.");
    case "too_large":
      return json(413, "This investigation is too large to share as one link.");
  }
}

export async function handleShareDelete(id: string, deps: ShareDeps): Promise<Response> {
  const who = ownerOf(deps.cookies);
  if (who === null || !(await deleteShare(deps.db, who.owner, id))) return json(404, "No such link.");
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

/** The owner's saved investigation, so a reload draws it again. No model call, no source call. */
export async function handleInvestigation(id: string, deps: ShareDeps): Promise<Response> {
  const who = ownerOf(deps.cookies);
  const log = who !== null && UUID.safeParse(id).success ? await readLog(deps.db, who.owner, id) : null;
  if (log === null) return json(404, NOT_FOUND);
  return new Response(JSON.stringify(log), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
