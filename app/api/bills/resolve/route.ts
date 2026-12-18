import { cookies } from "next/headers";
import { getDb } from "@/lib/db/client";
import { embedQuery } from "@/lib/bills/embed";
import { handleResolve } from "@/lib/bills/resolve";

/** Real bills whose titles hold an act's name or a topic, or are close to it in meaning, across every loaded Congress. One reply against the caps. */
export async function POST(req: Request): Promise<Response> {
  return handleResolve(req, { db: getDb(), cookies: await cookies(), embed: (t) => embedQuery(t) });
}
