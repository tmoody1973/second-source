import { sql } from "drizzle-orm";
import { easternDay } from "@/lib/eastern-day";
import type { Db } from "@/lib/db/client";
import { spendDaily } from "@/lib/db/schema";
import {
  COST_CENTS,
  GUEST_DAILY_REPLIES,
  GUEST_NETWORK_DAILY_CENTS,
  GUEST_NETWORK_DAILY_REPLIES,
  GUEST_OVERALL_DAILY_CENTS,
  NETWORK_CAP_MESSAGE,
  OVERALL_CEILING_MESSAGE,
  PERSON_CAP_MESSAGE,
  PRESENTER_CAP_MESSAGE,
  BOARD_CAP_MESSAGE,
  BOARD_DAILY_REPLIES,
  PRESENTER_DAILY_CENTS,
  SESSION_CAP,
  USER_DAILY_REPLIES,
  WEB_CAP_MESSAGE,
  WEB_DAILY_CENTS,
  type ChargeKind,
} from "./config";

/**
 * `network`: the guest's network key (lib/limits/guest.ts networkOf); its guests share one daily row. `presenter`: the presenter's
 * browser (T30a), charged on "presenter:*" in place of the network, the overall guest ceiling and the web row (security review I3).
 */
export type Who = { kind: "guest"; id: string; network?: string; presenter?: true } | { kind: "user"; id: string };
type Refusal = "person_cap" | "network_cap" | "overall_ceiling" | "web_cap" | "presenter_cap" | "board_cap";
export type ChargeResult = { ok: true } | { ok: false; reason: Refusal; message: string };

const MESSAGES: Record<Refusal, string> = {
  person_cap: PERSON_CAP_MESSAGE,
  network_cap: NETWORK_CAP_MESSAGE,
  overall_ceiling: OVERALL_CEILING_MESSAGE,
  web_cap: WEB_CAP_MESSAGE,
  presenter_cap: PRESENTER_CAP_MESSAGE,
  board_cap: BOARD_CAP_MESSAGE,
};
const NETWORK = /^net:[0-9a-f]{16}$/;
// The calendar day in New York as YYYY-MM-DD: the caps reset at midnight Eastern.
export { easternDay };

/**
 * What a call takes up front, in cents. A first answer reserves the agent session's whole cap (security review C1): the most it
 * can spend, so a burst of them cannot start more than the caps can pay for. settle() then gives back what it did not use.
 */
export const reserveCents = (what: ChargeKind): number => (what === "first_answer" ? Math.round(SESSION_CAP.costUsd * 100) : COST_CENTS[what]);

/** One daily row a call is counted on: whether it counts the call's reply, the caps it must stay within, and its refusal. */
type Row = { who: string; replies: boolean; cap: { replies?: number; cents?: number }; refused: Refusal };

/** The rows a call is counted on, the person's first, so when several would refuse the answer is person_cap. */
function rowsFor(who: Who, what: ChargeKind): Row[] {
  if (who.id === "" || who.id === "*") throw new Error("charge: invalid id");
  const person: Row = { who: `${who.kind}:${who.id}`, replies: true, cap: { replies: who.kind === "guest" ? GUEST_DAILY_REPLIES : USER_DAILY_REPLIES }, refused: "person_cap" };
  const web: Row[] = what === "web" ? [{ who: "web:*", replies: false, cap: { cents: WEB_DAILY_CENTS }, refused: "web_cap" }] : [];
  const board: Row[] = what === "board" ? [{ who: "board:*", replies: true, cap: { replies: BOARD_DAILY_REPLIES }, refused: "board_cap" }] : [];
  if (who.kind === "user") return [person, ...web, ...board];
  if (who.presenter) return [person, { who: "presenter:*", replies: false, cap: { cents: PRESENTER_DAILY_CENTS }, refused: "presenter_cap" }];
  if (who.network !== undefined && !NETWORK.test(who.network)) throw new Error("charge: invalid network");
  const network: Row[] = who.network === undefined ? [] : [{ who: who.network, replies: true, cap: { replies: GUEST_NETWORK_DAILY_REPLIES, cents: GUEST_NETWORK_DAILY_CENTS }, refused: "network_cap" }];
  return [person, ...network, { who: "guest:*", replies: false, cap: { cents: GUEST_OVERALL_DAILY_CENTS }, refused: "overall_ceiling" }, ...web, ...board];
}

/** Thrown inside the transaction to roll it back when a row refuses. */
class Refused extends Error {
  constructor(readonly reason: Refusal) {
    super(reason);
  }
}

/**
 * Add `cents` and `replies` to one row, only if the result stays within its caps.
 * One INSERT ... ON CONFLICT DO UPDATE ... WHERE ... RETURNING: no read first, so two requests cannot both pass the check.
 * Returns whether the row took the charge. (A first insert needs no check: every cap is larger than one charge.)
 */
export async function bump(tx: Pick<Db, "insert">, day: string, who: string, cents: number, replies: number, cap: Row["cap"]): Promise<boolean> {
  const within = [
    cap.replies === undefined ? undefined : sql`${spendDaily.replies} + ${replies} <= ${cap.replies}`,
    cap.cents === undefined ? undefined : sql`${spendDaily.cents} + ${cents} <= ${cap.cents}`,
  ].filter((c) => c !== undefined);
  const rows = await tx
    .insert(spendDaily)
    .values({ day, who, cents, replies })
    .onConflictDoUpdate({
      target: [spendDaily.day, spendDaily.who],
      set: { cents: sql`${spendDaily.cents} + ${cents}`, replies: sql`${spendDaily.replies} + ${replies}` },
      ...(within.length > 0 ? { setWhere: sql.join(within, sql` and `) } : {}),
    })
    .returning({ who: spendDaily.who });
  return rows.length > 0;
}

/** Every row takes `cents` and (where it counts them) `replies`, or none does: the transaction rolls back on the first refusal. */
async function add(db: Db, day: string, rows: readonly Row[], cents: number, replies: number): Promise<ChargeResult> {
  try {
    await db.transaction(async (tx) => {
      for (const r of rows) {
        const n = r.replies ? replies : 0;
        if (n === 0 && cents === 0) continue; // nothing to count here (a free call on a cents-only row)
        if (!(await bump(tx, day, r.who, cents, n, r.cap))) throw new Refused(r.refused);
      }
    });
    return { ok: true };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, reason: e.reason, message: MESSAGES[e.reason] };
    throw e;
  }
}

/**
 * Charge one call to a person for the day, before it runs: its reply (a repair fixes a reply already counted, so it adds none) and
 * reserveCents(what). Guests also count on their network's row and the shared "guest:*" ceiling, or the presenter on its own row.
 * If any row refuses, the transaction rolls back and nothing is charged.
 */
export async function charge(db: Db, who: Who, what: ChargeKind, today: string = easternDay()): Promise<ChargeResult> {
  return add(db, today, rowsFor(who, what), reserveCents(what), what === "repair" ? 0 : 1);
}

/**
 * Spend past the reserve while a session runs (security review C1): `cents` more on the same rows, only if every one stays within
 * its caps. False means a cap would be crossed: the caller cancels the session (lib/limits/meter.ts).
 */
export async function topUp(db: Db, who: Who, cents: number, today: string = easternDay()): Promise<boolean> {
  return (await add(db, today, rowsFor(who, "first_answer"), cents, 0)).ok;
}

/**
 * The call is over: its rows go from `reserved` (what charge() and topUp() took) to `cents`, what it really cost. Less gives the
 * difference back; more is added with no cap check, since it has already been spent. `refundReply`: the call never answered the
 * person (AI Gateway refused it, or it failed before its first word), so its reply is given back too. On the day it was charged;
 * never below zero.
 */
export async function settle(db: Db, who: Who, what: ChargeKind, day: string, s: { reserved: number; cents: number; refundReply: boolean }): Promise<void> {
  const delta = s.cents - s.reserved;
  const replies = s.refundReply && what !== "repair" ? -1 : 0;
  if (delta === 0 && replies === 0) return;
  const rows = rowsFor(who, what);
  await db.transaction(async (tx) => {
    for (const r of rows) {
      const n = r.replies ? replies : 0;
      if (n === 0 && delta === 0) continue;
      await tx
        .insert(spendDaily)
        .values({ day, who: r.who, cents: Math.max(delta, 0), replies: 0 })
        .onConflictDoUpdate({
          target: [spendDaily.day, spendDaily.who],
          set: { cents: sql`greatest(${spendDaily.cents} + ${delta}, 0)`, replies: sql`greatest(${spendDaily.replies} + ${n}, 0)` },
        });
    }
  });
}
