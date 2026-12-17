// The bill card's Congress.gov record: read through the record cache under the agent's own get_bill key, so a bill read once
// is read from the cache for a day. A record cached before the card kept summaries is read again. A source that fails, throws
// or takes too long gives "could not check": the card says so and the rest of the panel is written as before.
import { billCacheKey, billRecord, type ToolDeps } from "@/lib/agent/tools";
import { cached } from "@/lib/records/cache";
import type { CongressBill } from "@/lib/sources/congress";
import type { BillResult } from "./card";

const MAX_AGE_HOURS = 24;
const TIMEOUT_MS = 8_000;

export type BillLoader = (nodeId: string) => Promise<BillResult | null>;

/** null for a node that is not a bill. */
export function billLoader(d: ToolDeps, o: { timeoutMs?: number } = {}): BillLoader {
  return async (nodeId) => {
    const m = /^bill:(s|hr|sjres|hjres)(\d+)-(\d+)$/.exec(nodeId);
    if (!m) return null;
    const b = { congress: Number(m[3]), type: m[1] as string, number: Number(m[2]) };
    const read = (age: number) => cached<CongressBill>(d.db, billCacheKey(b), () => d.sources.getBill(b), billRecord(d), age);
    const load = async (): Promise<BillResult> => {
      let r = await read(MAX_AGE_HOURS);
      if (r.status === "ok" && r.rows[0]?.summaries === undefined) r = await read(0);
      if (r.status === "none") return { status: "none" };
      if (r.status !== "ok" || !r.rows[0]) return { status: "could_not_check" };
      return { status: "ok", bill: r.rows[0], fetchedAt: r.fetchedAt };
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<BillResult>((resolve) => {
      timer = setTimeout(() => resolve({ status: "could_not_check" }), o.timeoutMs ?? TIMEOUT_MS);
    });
    try {
      return await Promise.race([load(), late]);
    } catch (e) {
      console.error(`bill card: Congress.gov read failed (${e instanceof Error ? e.constructor.name : typeof e})`);
      return { status: "could_not_check" };
    } finally {
      clearTimeout(timer);
    }
  };
}
