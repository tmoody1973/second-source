// POST /api/bills/card: a bill card read again, for the card's Try again when lda.gov was too busy to answer every page
// (decision 032). The bill's Congress.gov record and every lobbying form that names it are read the way a bill question reads
// them (lib/bill/load.ts), and the card statement is written in code (lib/panel/statements.ts). No model call, no money; it
// counts one reply against the guest's daily caps, as the walkthrough's bill does.
import { z } from "zod";
import { json } from "@/lib/ask/handler";
import { LOADED_FROM } from "@/lib/bills/detect";
import { billCard, type BillLobbying } from "@/lib/bill/card";
import type { BillStages } from "@/lib/bill/load";
import { paid, type LearnDeps } from "@/lib/learn/handler";
import { currentCongress } from "@/lib/learn/walk";
import { rosterEntry } from "@/lib/member/roster";
import { billCardStatement } from "@/lib/panel/statements";
import { easternDay } from "@/lib/limits/spend";
import { guestId } from "@/lib/limits/guest";
import { takeLease } from "@/lib/limits/lease";
import { parseBillId } from "@/lib/sources/lda";

const STAY = "so the bars from the earlier read stay.";
/** Why a read again does not replace the card, or null when it has rows to show (or found none at all, which is a result). */
export function keptBecause(l: BillLobbying): string | null {
  if (l.status === "ok") return l.busy && l.rows.length === 0 ? `lda.gov was too busy to answer this time, ${STAY}` : null;
  switch (l.reason) {
    case "late":
    case "counting":
      return `The new read is still being counted, ${STAY} Try again in a minute.`;
    case "rate_limited":
      return `lda.gov asked the app to wait${l.retryAfterSec !== undefined ? ` ${l.retryAfterSec} seconds` : ""} before reading more, ${STAY}`;
    case "bill_record":
      return `Congress.gov did not answer, ${STAY}`;
    case "no_bill":
      return `Congress.gov has no bill with this number, ${STAY}`;
    case "partial":
      return `More filings name the bill than one search reads, ${STAY}`;
    default:
      return `lda.gov did not answer, ${STAY}`;
  }
}

const shape = z.object({ nodeId: z.string().regex(/^bill:[a-z]+\d+-\d+$/) });

/** One read of lda.gov again per bill per minute per guest (security review I4); any other Try again is served from the cache. */
const AGAIN_SECONDS = 60;

/**
 * `stages` reads through the cache; `freshStages` reads lda.gov again (decision 036). Order (security review I4): the request is
 * checked, then charged against the caps, and only then is anything read.
 */
export async function handleBillCard(req: Request, deps: LearnDeps & { stages: BillStages; freshStages?: BillStages }): Promise<Response> {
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
  const ok = await paid(req, deps);
  if (ok instanceof Response) return ok;
  const again = deps.freshStages !== undefined && (await takeLease(deps.db, `again:guest:${guestId(deps.cookies).id}:${parsed.data.nodeId}`, AGAIN_SECONDS)) !== null;
  const stages = (again && deps.freshStages ? deps.freshStages : deps.stages)(parsed.data.nodeId);
  if (!stages) return json(400, "Invalid request. nodeId: invalid.");
  const [bill, lobbying] = await Promise.all([stages.bill, stages.lobbying]);
  // A read again with no rows keeps the card it replaces (fix 4c): its bars stay, and the card says why.
  const kept = keptBecause(lobbying);
  if (kept) return new Response(JSON.stringify({ kept }), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store", ...ok.cookie } });
  const statement = `${billCardStatement(billCard({ nodeId: parsed.data.nodeId, result: bill, lobbying, today, roster: rosterEntry }))}\n`;
  return new Response(JSON.stringify({ statement }), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store", ...ok.cookie } });
}
