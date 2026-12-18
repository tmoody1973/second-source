import { cookies } from "next/headers";
import { getDb } from "@/lib/db/client";
import { handleTopic } from "@/lib/learn/handler";
import { getBillBrief } from "@/lib/sources/congress";
import { searchBills } from "@/lib/sources/govinfo";

/** Task 32c: real bills of the current Congress for a typed topic, for the person to pick from. No model call. */
export async function POST(req: Request): Promise<Response> {
  return handleTopic(req, { db: getDb(), cookies: await cookies(), searchBills: (w, c) => searchBills(w, c), getBillBrief: (b) => getBillBrief(b) });
}
