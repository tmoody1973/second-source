// A short lease on a key, held in a spend_daily row (no new table, so no migration): `replies` is 1 while it is held and `cents`
// holds when it runs out, in epoch seconds. Used for one open /api/ask per guest (security review C1b) and for a bill card's
// Try again, one per bill per minute per guest (I4). A lease that is never let go (a crashed request) runs out on its own.
// ponytail: `cents` as epoch seconds fits an int4 until 2038; a lease table with a timestamptz column if this outlives that.
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { spendDaily } from "@/lib/db/schema";
import { easternDay } from "./spend";

export type Lease = { day: string; who: string; until: number };

/** The lease on `key` for `seconds`, or null while someone else holds one that has not run out. One conditional upsert. */
export async function takeLease(db: Db, key: string, seconds: number, now: number = Date.now(), day: string = easternDay(new Date(now))): Promise<Lease | null> {
  const who = `lease:${key}`;
  const at = Math.floor(now / 1000);
  const until = at + seconds;
  const rows = await db
    .insert(spendDaily)
    .values({ day, who, cents: until, replies: 1 })
    .onConflictDoUpdate({
      target: [spendDaily.day, spendDaily.who],
      set: { cents: until, replies: 1 },
      setWhere: sql`${spendDaily.replies} = 0 or ${spendDaily.cents} < ${at}`,
    })
    .returning({ who: spendDaily.who });
  return rows.length > 0 ? { day, who, until } : null;
}

/** Lets a lease go, unless it already ran out and someone else took it. */
export async function dropLease(db: Db, lease: Lease): Promise<void> {
  await db
    .update(spendDaily)
    .set({ replies: 0 })
    .where(and(eq(spendDaily.day, lease.day), eq(spendDaily.who, lease.who), eq(spendDaily.cents, lease.until)));
}

/** takeLease, asking again every `everyMs` for up to `waitMs`: a request that replaces one the person just left gets through. */
export async function awaitLease(db: Db, key: string, seconds: number, waitMs: number, everyMs = 100): Promise<Lease | null> {
  const end = Date.now() + waitMs;
  for (;;) {
    const got = await takeLease(db, key, seconds);
    if (got !== null || Date.now() >= end) return got;
    await new Promise((r) => setTimeout(r, everyMs));
  }
}
