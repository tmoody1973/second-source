// POST /api/bills/resolve: the ask box sends the act or topic a question names (lib/bills/detect.ts) and gets back the real
// bills whose titles hold it, across every loaded Congress, for the person to pick from. The app's own database only: no model,
// no outside call, no money. Each search runs a full-text query, so it counts one reply against the daily caps (security review M6).
import { z } from "zod";
import { json } from "@/lib/ask/handler";
import { paid, type LearnDeps } from "@/lib/learn/handler";
import { searchBillTitles } from "./search";

const shape = z.object({ phrase: z.string().trim().min(2).max(200) });

export async function handleResolve(req: Request, deps: LearnDeps): Promise<Response> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json(400, "Invalid request. The body must be JSON.");
  }
  const parsed = shape.safeParse(raw);
  if (!parsed.success) return json(400, "Type a name or topic of two to 200 characters.");
  const ok = await paid(req, deps);
  if (ok instanceof Response) return ok;
  try {
    const found = await searchBillTitles(deps.db, parsed.data.phrase);
    return new Response(JSON.stringify(found), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store", ...ok.cookie } });
  } catch (e) {
    console.error(`bills/resolve: title search failed (${e instanceof Error ? e.constructor.name : typeof e})`); // the class only (M7)
    return json(503, "Could not check. The bill list did not answer just now. Try again in a moment.");
  }
}
