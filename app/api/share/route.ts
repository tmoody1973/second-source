import { cookies } from "next/headers";
import { getDb } from "@/lib/db/client";
import { handleShareCreate } from "@/lib/share/handler";

/** Makes a shared link to the guest's own investigation: a frozen copy of what was on screen (shares wave). */
export async function POST(req: Request): Promise<Response> {
  return handleShareCreate(req, { db: getDb(), cookies: await cookies() });
}
