// The real sources and database the tools run against. Imported inside execute so a cold build does not open a connection.
import { getDb } from "../../lib/db/client";
import type { ToolDeps } from "../../lib/agent/tools";
import { getBill } from "../../lib/sources/congress";
import { getReceipts } from "../../lib/sources/fec";
import { getFiling, searchFilings } from "../../lib/sources/lda";

/**
 * How long the agent's bill search may wait on lda.gov before it answers with the filings read so far (decision 040). eve's client
 * treats 30 s with no stream line as a dropped stream, and on the owner's S. 1367 run the reply ended about 35 s after the
 * search began, with nothing drawn. 20 s leaves the model's next step room to start inside that, and keeps the first box near the
 * 16 s it took before the shared read; lda.gov's Retry-After alone is 38 to 49 s, so a search never waits one out.
 */
export const SEARCH_BUDGET_MS = 20_000;

export const toolDeps = (): ToolDeps => ({
  db: getDb(),
  budgetMs: SEARCH_BUDGET_MS,
  sources: { searchFilings: (q, o) => searchFilings(q, { maxPages: 2, ...o }), getFiling: (u) => getFiling(u), getBill: (b) => getBill(b), getReceipts: (q) => getReceipts(q) },
});
