// POST /api/bills/card: a bill card read again, for the card's Try again when lda.gov was too busy to answer every page
// (decision 032). The bill's Congress.gov record and every lobbying form that names it are read the way a bill question reads
// them (lib/bill/load.ts), and the card statement is written in code (lib/panel/statements.ts). No model call, no money; it
// counts one reply against the guest's daily caps, as the walkthrough's bill does.
import { z } from "zod";
import { json } from "@/lib/ask/handler";
import { LOADED_FROM } from "@/lib/bills/detect";
import { billCard } from "@/lib/bill/card";
import type { BillStages } from "@/lib/bill/load";
import { paid, type LearnDeps } from "@/lib/learn/handler";
import { currentCongress } from "@/lib/learn/walk";
import { rosterEntry } from "@/lib/member/roster";
import { billCardStatement } from "@/lib/panel/statements";
import { easternDay } from "@/lib/limits/spend";
import { parseBillId } from "@/lib/sources/lda";

const shape = z.object({ nodeId: z.string().regex(/^bill:[a-z]+\d+-\d+$/) });

export async function handleBillCard(req: Request, deps: LearnDeps & { stages: BillStages }): Promise<Response> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json(400, "Invalid request. The body must be JSON.");
  }
  const parsed = shape.safeParse(raw);
  const ref = parsed.success ? parseBillId(parsed.data.nodeId.slice(5)) : null;
  const today = deps.today ?? easternDay();
  if (!parsed.success || !ref || ref.congress < LOADED_FROM || ref.congress > currentCongress(today)) return json(400, "Invalid request. nodeId: invalid.");
  const stages = deps.stages(parsed.data.nodeId);
  if (!stages) return json(400, "Invalid request. nodeId: invalid.");
  const ok = await paid(req, deps);
  if (ok instanceof Response) return ok;
  const [bill, lobbying] = await Promise.all([stages.bill, stages.lobbying]);
  const statement = `${billCardStatement(billCard({ nodeId: parsed.data.nodeId, result: bill, lobbying, today, roster: rosterEntry }))}\n`;
  return new Response(JSON.stringify({ statement }), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store", ...ok.cookie } });
}
