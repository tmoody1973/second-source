import { cookies } from "next/headers";
import { getDb } from "@/lib/db/client";
import { getBill } from "@/lib/sources/congress";
import { getReceipts } from "@/lib/sources/fec";
import { getFiling, searchFilings } from "@/lib/sources/lda";
import { handleTool } from "@/lib/tools/handler";

export async function POST(req: Request, ctx: RouteContext<"/api/tools/[name]">): Promise<Response> {
  const { name } = await ctx.params;
  return handleTool(name, req, {
    db: getDb(),
    cookies: await cookies(),
    sources: { searchFilings: (q, o) => searchFilings(q, { maxPages: 2, ...o }), getFiling: (u) => getFiling(u), getBill: (b) => getBill(b), getReceipts: (q) => getReceipts(q) },
  });
}
