import { cookies } from "next/headers";
import { getDb } from "@/lib/db/client";
import { streamChat } from "@/lib/model/gateway";
import { handleTap } from "@/lib/tap/handler";
import { getBill } from "@/lib/sources/congress";
import { getReceipts } from "@/lib/sources/fec";
import { getFiling, searchFilings } from "@/lib/sources/lda";

export const maxDuration = 300;

export async function POST(req: Request): Promise<Response> {
  return handleTap(req, {
    db: getDb(),
    cookies: await cookies(),
    chat: (r) => streamChat({ model: "google/gemini-3.8-flash", messages: r.messages, signal: r.signal, onUsage: r.onUsage }),
    sources: { searchFilings: (q, o) => searchFilings(q, { maxPages: 2, ...o }), getFiling: (u) => getFiling(u), getBill: (b) => getBill(b), getReceipts: (q) => getReceipts(q) },
  });
}
