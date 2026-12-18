import { cookies } from "next/headers";
import { getDb } from "@/lib/db/client";
import { embedQuery } from "@/lib/bills/embed";
import { handleTopic } from "@/lib/learn/handler";
import { getBillBrief } from "@/lib/sources/congress";
import { searchBills } from "@/lib/sources/govinfo";

/** Task 32c: real bills for a typed topic, by title words and meaning, for the person to pick from. No model answer; one embedding call. */
export async function POST(req: Request): Promise<Response> {
  return handleTopic(req, { db: getDb(), cookies: await cookies(), embed: (t) => embedQuery(t), searchBills: (w, c) => searchBills(w, c), getBillBrief: (b) => getBillBrief(b) });
}
