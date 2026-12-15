import { cookies } from "next/headers";
import { getDb } from "@/lib/db/client";
import { handleAsk } from "@/lib/ask/handler";
import { eveSession } from "@/lib/ask/eve-session";
import { repair } from "@/lib/model/autofix";

export const maxDuration = 300;

export async function POST(req: Request): Promise<Response> {
  return handleAsk(req, {
    db: getDb(),
    cookies: await cookies(),
    session: eveSession(new URL(req.url).origin),
    repair: (r) => repair(r),
  });
}
