import { cookies } from "next/headers";
import { toolDeps } from "@/agent/lib/deps";
import { billStages } from "@/lib/bill/load";
import { handleLearnBill } from "@/lib/learn/handler";

export const maxDuration = 300;
/** As long as a first answer waits for a bill's count: it reads every filing that names the bill. */
const COUNT_MS = 60_000;

/** Task 32c: the five screens for a picked bill, from every lobbying form that names it. No model call. */
export async function POST(req: Request): Promise<Response> {
  const { db, sources } = toolDeps();
  return handleLearnBill(req, { db, cookies: await cookies(), stages: billStages({ db, sources }, { countMs: COUNT_MS }) });
}
