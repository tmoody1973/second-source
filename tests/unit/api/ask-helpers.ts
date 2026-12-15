import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { spendDaily } from "@/lib/db/schema";
import { handleAsk } from "@/lib/ask/handler";
import type { SessionFn } from "@/lib/ask/session";
import { easternDay } from "@/lib/limits/spend";
import { putRecords } from "@/lib/records/cache";
import { decodeEvents, type StreamEvent } from "@/lib/stream/events";
import type { RepairRequest } from "@/lib/model/autofix";
import { cachedRecords } from "../map/helpers";

export const GUEST = "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a11";
export const jar = (value: string | undefined) => ({ get: (n: string) => (n === "ss_guest" && value !== undefined ? { value } : undefined) });

export const VALID_REPAIR = 'root = Stack([map, panel])\nmap = MapCanvas([], [])\npanel = Panel("Repaired", [t])\nt = TextBlock("A record-based sentence.")';

export const fakeSession = (text: string, size = 40): SessionFn =>
  async function* () {
    for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
  };

export type Repairs = { calls: RepairRequest[]; fn: (r: RepairRequest) => Promise<string> };
export const fakeRepair = (text = VALID_REPAIR): Repairs => {
  const calls: RepairRequest[] = [];
  return { calls, fn: async (r) => (calls.push(r), text) };
};

export const post = (db: Db, session: SessionFn, body: unknown, o: { repair?: Repairs; cookie?: string | undefined } = {}): Promise<Response> =>
  handleAsk(
    new Request("http://localhost/api/ask", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "content-type": "application/json" } }),
    { db, cookies: jar("cookie" in o ? o.cookie : GUEST), session, repair: (o.repair ?? fakeRepair()).fn },
  );

export async function events(res: Response): Promise<StreamEvent[]> {
  const out: StreamEvent[] = [];
  let carry = "";
  const reader = (res.body as ReadableStream<Uint8Array>).getReader();
  const dec = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    const d = decodeEvents(dec.decode(value, { stream: !done }), carry);
    out.push(...d.events);
    carry = d.carry;
    if (done) return out;
  }
}

export const seedCache = (db: Db) => putRecords(db, [...cachedRecords().values()]);
export const useUp = (db: Db, replies: number) => db.insert(spendDaily).values({ day: easternDay(), who: `guest:${GUEST}`, cents: 0, replies });
export const spentRow = async (db: Db, who: string) => (await db.select().from(spendDaily).where(and(eq(spendDaily.day, easternDay()), eq(spendDaily.who, who))))[0];
