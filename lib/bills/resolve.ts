// POST /api/bills/resolve: the ask box sends the act or topic a question names (lib/bills/detect.ts) and gets back the real
// bills whose titles hold it, across every loaded Congress, for the person to pick from. The app's own database only: no model,
// no outside call, no money, so it counts against no cap.
import { z } from "zod";
import { json } from "@/lib/ask/handler";
import type { Db } from "@/lib/db/client";
import { searchBillTitles } from "./search";

const shape = z.object({ phrase: z.string().trim().min(2).max(200) });

export async function handleResolve(req: Request, deps: { db: Db }): Promise<Response> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json(400, "Invalid request. The body must be JSON.");
  }
  const parsed = shape.safeParse(raw);
  if (!parsed.success) return json(400, "Type a name or topic of two to 200 characters.");
  try {
    const found = await searchBillTitles(deps.db, parsed.data.phrase);
    return new Response(JSON.stringify(found), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch (e) {
    console.error("bills/resolve: title search failed", e);
    return json(503, "Could not check. The bill list did not answer just now. Try again in a moment.");
  }
}
