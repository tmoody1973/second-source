import { sql } from "drizzle-orm";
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
  USER_DAILY_REPLIES,
  WEB_CAP_MESSAGE,
  WEB_DAILY_CENTS,
  type ChargeKind,
} from "./config";

/** `network`: the guest's network key (lib/limits/guest.ts networkOf); its guests share one daily row. */
export type Who = { kind: "guest"; id: string; network?: string } | { kind: "user"; id: string };
export type ChargeResult = { ok: true } | { ok: false; reason: "person_cap" | "network_cap" | "overall_ceiling" | "web_cap"; message: string };

const OVERALL_ROW = "guest:*";
const WEB_ROW = "web:*";
const FORMAT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

/** The calendar day in New York as YYYY-MM-DD: the caps reset at midnight Eastern. */
export const easternDay = (now: Date = new Date()): string => FORMAT.format(now);

/** Thrown inside the transaction to roll it back when a shared row refuses. */
class CeilingRefused extends Error {}
class NetworkRefused extends Error {}
class WebRefused extends Error {}

/**
 * Add `cents` and `replies` to one row, only if the result stays within `capReplies` / `capCents`.
 * One INSERT ... ON CONFLICT DO UPDATE ... WHERE ... RETURNING: no read first, so two requests cannot both pass the check.
 * Returns whether the row took the charge. (A first insert needs no check: every cap is larger than one charge.)
 */
async function bump(tx: Pick<Db, "insert">, day: string, who: string, cents: number, replies: number, cap: { replies?: number; cents?: number }): Promise<boolean> {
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
      setWhere: sql.join(within, sql` and `),
    })
    .returning({ who: spendDaily.who });
  return rows.length > 0;
}

/**
 * After a call, the cost the Gateway reported beyond what charge() took (security review I2): added to the person's row, the
 * network's and the overall guest ceiling's, with no cap check, since the call has already run. The next charge sees it.
 * Nothing is ever refunded: a call cheaper than its estimate keeps the estimate.
 */
export async function chargeActual(db: Db, who: Who, what: ChargeKind, costUsd: number, today: string = easternDay()): Promise<number> {
  const extra = Math.ceil(costUsd * 100) - COST_CENTS[what];
  if (!(extra > 0) || who.id === "" || who.id === "*") return 0;
  const add = (tx: Pick<Db, "insert">, row: string) =>
    tx
      .insert(spendDaily)
      .values({ day: today, who: row, cents: extra, replies: 0 })
      .onConflictDoUpdate({ target: [spendDaily.day, spendDaily.who], set: { cents: sql`${spendDaily.cents} + ${extra}` } });
  await db.transaction(async (tx) => {
    await add(tx, `${who.kind}:${who.id}`);
    if (who.kind === "guest" && who.network !== undefined && /^net:[0-9a-f]{16}$/.test(who.network)) await add(tx, who.network);
    if (who.kind === "guest") await add(tx, OVERALL_ROW);
  });
  return extra;
}

/**
 * Charge one model call to a person for the day. Replies are counted per person; guests also add their cents to the shared
 * "guest:*" row, which stops all guests at the overall ceiling. The person row is checked first, so when both would refuse the
 * answer is person_cap. If the ceiling refuses, the transaction rolls back and nothing is charged.
 */
export async function charge(db: Db, who: Who, what: ChargeKind, today: string = easternDay()): Promise<ChargeResult> {
  if (who.id === "" || who.id === "*") throw new Error("charge: invalid id");
  const cents = COST_CENTS[what];
  const replies = what === "repair" ? 0 : 1; // a repair fixes a reply already counted
  const person = `${who.kind}:${who.id}`;
  const cap = who.kind === "guest" ? GUEST_DAILY_REPLIES : USER_DAILY_REPLIES;
  try {
    return await db.transaction(async (tx) => {
      if (!(await bump(tx, today, person, cents, replies, { replies: cap }))) {
        return { ok: false, reason: "person_cap", message: PERSON_CAP_MESSAGE } as const;
      }
      if (who.kind === "guest" && who.network !== undefined) {
        if (!/^net:[0-9a-f]{16}$/.test(who.network)) throw new Error("charge: invalid network");
        if (!(await bump(tx, today, who.network, cents, replies, { replies: GUEST_NETWORK_DAILY_REPLIES, cents: GUEST_NETWORK_DAILY_CENTS }))) throw new NetworkRefused();
      }
      if (who.kind === "guest" && cents > 0 && !(await bump(tx, today, OVERALL_ROW, cents, 0, { cents: GUEST_OVERALL_DAILY_CENTS }))) {
        throw new CeilingRefused();
      }
      if (what === "web" && !(await bump(tx, today, WEB_ROW, cents, 0, { cents: WEB_DAILY_CENTS }))) throw new WebRefused();
      return { ok: true } as const;
    });
  } catch (e) {
    if (e instanceof NetworkRefused) return { ok: false, reason: "network_cap", message: NETWORK_CAP_MESSAGE };
    if (e instanceof CeilingRefused) return { ok: false, reason: "overall_ceiling", message: OVERALL_CEILING_MESSAGE };
    if (e instanceof WebRefused) return { ok: false, reason: "web_cap", message: WEB_CAP_MESSAGE };
    throw e;
  }
}
