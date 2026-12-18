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
      /** Set when a page cap stopped the fetch with more records left: the rows are a partial list. */
      truncated?: { fetched: number; reason: "page_cap" };
    }
  | { status: "none"; fetchedAt: string }
  | CouldNotCheck;
