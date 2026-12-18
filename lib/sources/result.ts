// How a source answers. "none" means the source was asked and had nothing;
// "could_not_check" means we do not know. The screen must never confuse the two.
export type SourceName = "lda" | "fec" | "congress" | "senate" | "legislators" | "govinfo";

export type CouldNotCheck = {
  status: "could_not_check";
  source: SourceName;
  reason: "rate_limited" | "timeout" | "server_error" | "bad_request";
  httpStatus?: number;
  retryAfterSec?: number;
};

export type SourceResult<T> =
  | {
      status: "ok";
      rows: readonly T[];
      fetchedAt: string;
      /** Set when the rows are a partial list: a page cap stopped the fetch with more left, or the source stopped answering. */
      truncated?: Truncated;
      /** A list cut short because the source was busy, served from the record cache within BUSY_KEEP_MS (lib/records/cache.ts):
       *  `fetchedAt` is when it was read, so the screen can say how long ago. */
      kept?: true;
    }
  | { status: "none"; fetchedAt: string }
  | CouldNotCheck;

/**
 * Why a list is partial. `fetched`: records kept. page_cap: the fetch stopped at its page limit. source_busy: a later page went
 * unanswered (a 429 past the wait we hold for, a timeout or a 5xx after retries), so what was read is kept and the rest is not.
 * `read` and `of`: the result rows read and the rows the source listed, when it said; lda.gov lists a filing once per activity
 * that matches, so these count search results, not distinct forms. For a search joined from several (a bill's, lib/agent/tools.ts):
 * `unanswered`, searches that got no answer at all; `unchecked`, report groups whose later amendments could not be looked up.
 */
export type Truncated = {
  fetched: number;
  /** ceiling: a bill's read stopped at its ceiling of results, newest first (lib/agent/tools.ts RESULTS_CEILING). */
  reason: "page_cap" | "source_busy" | "ceiling";
  read?: number;
  of?: number;
  unanswered?: number;
  unchecked?: number;
  /** How many searches `read` and `of` add up: the ones cut short, not every search sent. */
  searches?: number;
  /** A bill's search (Job C): how much of its number searches and of its title search was read, so the screen can say which. */
  numbers?: PartRead;
  title?: PartRead;
  /** The first and last day the filings kept were posted (YYYY-MM-DD, as filed): what a partial list covers. */
  posted?: { from: string; to: string };
};

/** whole: every search of the group was read in full; none: none was answered; part: anything between. */
export type PartRead = "whole" | "part" | "none";
