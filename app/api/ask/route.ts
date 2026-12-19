import { cookies } from "next/headers";
import { handleAsk } from "@/lib/ask/handler";
import { agentOrigin, eveSession } from "@/lib/ask/eve-session";
import { panelSession } from "@/lib/ask/panel-session";
import { billLoader, billStages } from "@/lib/bill/load";
import { repair } from "@/lib/model/autofix";
import { streamChat } from "@/lib/model/gateway";
import { toolDeps } from "@/agent/lib/deps";

export const maxDuration = 300;
const FIRST_ANSWER_COUNT_MS = 60_000;

export async function POST(req: Request): Promise<Response> {
  const { db, sources } = toolDeps();
  const loadBill = billLoader({ db, sources });
  return handleAsk(req, {
    db,
    cookies: await cookies(),
    session: eveSession(agentOrigin(req.url)),
    panelSession: panelSession(db, (r) => streamChat(r), loadBill),
    loadBill,
    // A first answer sends the bill's record at once and waits longer for the count, which reads every filing that names it.
    billStages: billStages({ db, sources }, { countMs: FIRST_ANSWER_COUNT_MS }),
    sources,
    repair: (r) => repair(r),
  });
}
