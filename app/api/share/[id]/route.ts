import { cookies } from "next/headers";
import { getDb } from "@/lib/db/client";
import { handleShareDelete } from "@/lib/share/handler";

/** Deletes a shared link; only the owner of its investigation can. */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/share/[id]">): Promise<Response> {
  const { id } = await ctx.params;
  return handleShareDelete(id, { db: getDb(), cookies: await cookies() });
}
