import { cookies } from "next/headers";
import { toolDeps } from "@/agent/lib/deps";
import { billStages } from "@/lib/bill/load";
import { handleBillCard } from "@/lib/bill/refetch";

export const maxDuration = 300;
/** As long as a first answer waits for a bill's count: it reads every filing that names the bill. */
const COUNT_MS = 60_000;

/** A bill card read again (its Try again). No model call. */
export async function POST(req: Request): Promise<Response> {
  const { db, sources } = toolDeps();
  // Try again reads lda.gov again, a list it was too busy to finish included (decision 036), once per bill per minute per guest;
  // any other call is served from the cache (security review I4).
  return handleBillCard(req, {
    db,
    cookies: await cookies(),
    stages: billStages({ db, sources }, { countMs: COUNT_MS }),
    freshStages: billStages({ db, sources, busyKeepMs: 0 }, { countMs: COUNT_MS }),
  });
}
