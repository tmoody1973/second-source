import { cookies } from "next/headers";
import { getDb } from "@/lib/db/client";
import { handleResolve } from "@/lib/bills/resolve";

/** Real bills whose titles hold an act's name or a topic, across every loaded Congress. No model call; one reply against the caps. */
export async function POST(req: Request): Promise<Response> {
  return handleResolve(req, { db: getDb(), cookies: await cookies() });
}
