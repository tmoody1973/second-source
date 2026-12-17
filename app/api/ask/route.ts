import { cookies } from "next/headers";
import { handleAsk } from "@/lib/ask/handler";
import { agentOrigin, eveSession } from "@/lib/ask/eve-session";
import { panelSession } from "@/lib/ask/panel-session";
import { billLoader } from "@/lib/bill/load";
import { repair } from "@/lib/model/autofix";
import { streamChat } from "@/lib/model/gateway";
import { toolDeps } from "@/agent/lib/deps";

export const maxDuration = 300;

export async function POST(req: Request): Promise<Response> {
  const { db, sources } = toolDeps();
  const loadBill = billLoader({ db, sources });
  return handleAsk(req, {
    db,
    cookies: await cookies(),
    session: eveSession(agentOrigin(req.url)),
    panelSession: panelSession(db, (r) => streamChat(r), loadBill),
    loadBill,
    sources,
    repair: (r) => repair(r),
  });
}
