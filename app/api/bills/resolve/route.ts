import { getDb } from "@/lib/db/client";
import { handleResolve } from "@/lib/bills/resolve";

/** Real bills whose titles hold an act's name or a topic, across every loaded Congress. No model call, no money. */
export async function POST(req: Request): Promise<Response> {
  return handleResolve(req, { db: getDb() });
}
