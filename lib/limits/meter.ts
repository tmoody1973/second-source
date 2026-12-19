// What one model call costs, metered while it runs (fix wave 1: security review C1 and I1). charge() took reserveCents up front;
// each cost AI Gateway reports comes through onUsage. Past the reserve, the excess is topped up on the same rows while the caps
// allow, and the call is stopped (`signal`) the moment one would be crossed. settle() ends the call at what it really cost.
import type { Db } from "@/lib/db/client";
import { COST_CENTS, type ChargeKind } from "./config";
import { reserveCents, settle, topUp, type Who } from "./spend";

/** Dollars to whole cents, rounded up; the 4-place round first drops float noise (0.25 * 100 is 25.000000000000004). */
export const usdToCents = (usd: number): number => Math.ceil(Number((usd * 100).toFixed(4)));

const errorClass = (e: unknown): string => (e instanceof Error ? e.constructor.name : typeof e);

export type SpendMeter = {
  /** Aborted when a top-up is refused (or cannot be written): the caller passes it to the model call so the call stops. */
  readonly signal: AbortSignal;
  onUsage(costUsd: number): void;
  /** Resolves once every top-up so far has been written or refused. */
  idle(): Promise<void>;
  /**
   * The call is over. `refundable`: AI Gateway refused it, or the server failed before its first word, and the person did not
   * leave: its reply is given back and it ends at what it measured (nothing, usually). Otherwise it ends at the measured cost, or
   * the estimate when the Gateway reported none; a call the person left keeps at least the estimate, since the step in flight
   * when they left was billed but never reported.
   */
  settle(s: { refundable: boolean; aborted: boolean }): Promise<void>;
};

export function spendMeter(db: Db, who: Who, what: ChargeKind, day: string): SpendMeter {
  const stop = new AbortController();
  let reserved = reserveCents(what);
  let costUsd = 0;
  let reported = false;
  let pending: Promise<void> = Promise.resolve();
  const check = async () => {
    const extra = usdToCents(costUsd) - reserved;
    if (extra <= 0 || stop.signal.aborted) return;
    try {
      if (await topUp(db, who, extra, day)) {
        reserved += extra;
        return;
      }
      console.warn("spend: a call passed its reserve and a daily cap would be crossed; stopping it");
    } catch (e) {
      console.error(`spend: topping up a call failed (${errorClass(e)}); stopping it`); // fail closed: unpaid spend never runs on
    }
    stop.abort();
  };
  return {
    signal: stop.signal,
    onUsage(usd) {
      costUsd += usd;
      reported = true;
      pending = pending.then(check);
    },
    idle: () => pending,
    async settle({ refundable, aborted }) {
      await pending;
      const measured = reported ? usdToCents(costUsd) : null;
      const estimate = COST_CENTS[what];
      const cents = refundable ? (measured ?? 0) : measured === null ? estimate : aborted ? Math.max(measured, estimate) : measured;
      await settle(db, who, what, day, { reserved, cents, refundReply: refundable });
    },
  };
}
