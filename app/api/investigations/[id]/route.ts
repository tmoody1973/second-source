import { cookies } from "next/headers";
import { getDb } from "@/lib/db/client";
import { handleInvestigation } from "@/lib/share/handler";

/** The owner's saved investigation, for a reload: saved events only, no model call, no source call. */
export async function GET(_req: Request, ctx: RouteContext<"/api/investigations/[id]">): Promise<Response> {
  const { id } = await ctx.params;
  return handleInvestigation(id, { db: getDb(), cookies: await cookies() });
}
