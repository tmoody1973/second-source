// The app-wide cap on live committee boards (decision 064): a board that reads FEC and lda.gov (a cache miss) takes one of
// LIVE_BOARDS_PER_HOUR for the clock hour, from every visitor together. Counted in a spend_daily row, as the lease is (no new
// table): one conditional upsert, so the count holds across server instances and two requests cannot both take the last one.
// ponytail: a fixed clock-hour window, so up to twice the cap can land either side of the top of an hour; a sliding window if
// that ever matters for the FEC's 60-a-minute limit (the limiter in lib/sources/http.ts still spaces the calls out).
import type { Db } from "@/lib/db/client";
import { bump } from "./spend";

/**
 * A live Banking board (24 seats) was estimated at about 50 FEC and 100 lda.gov calls (the design spec); the recorded 4-seat
 * stand-in measured 34 FEC and 4 lda.gov HTTP pages, two of its reads stubbed with no page (decision 064). 10 live boards an
 * hour is then about 500 of the FEC key's 1,000 an hour (decision 054), leaving the rest for first answers and panels.
 */
export const LIVE_BOARDS_PER_HOUR = 10;

const EASTERN_CLOCK = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", hour12: true });

/** A moment as Washington's clock reads it: "10:05 am". */
export const easternClock = (at: Date): string => EASTERN_CLOCK.format(at).replace(/\s?AM$/, " am").replace(/\s?PM$/, " pm");

/** The row a clock hour is counted on: its UTC day and hour. */
const hourRow = (at: Date) => ({ day: at.toISOString().slice(0, 10), who: `board-live:${at.toISOString().slice(11, 13)}` });

/** Takes one of this hour's live boards; false when they are all taken. */
export async function takeLiveBoard(db: Db, at: Date): Promise<boolean> {
  const { day, who } = hourRow(at);
  return bump(db, day, who, 0, 1, { replies: LIVE_BOARDS_PER_HOUR });
}

/** The one line a refused live board shows: what happened and when it ends, in records-and-dates words. */
export function liveBoardsMessage(at: Date): string {
  const next = new Date(Math.floor(at.getTime() / 3_600_000) * 3_600_000 + 3_600_000);
  const left = Math.max(1, Math.ceil((next.getTime() - at.getTime()) / 60_000));
  return `Fresh committee boards are paused: this app has made its ${LIVE_BOARDS_PER_HOUR} fresh reads of the filings for this hour. They resume at ${easternClock(next)} Eastern, in about ${left} minute${left === 1 ? "" : "s"}.`;
}
