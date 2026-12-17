// The real sources and database the tools run against. Imported inside execute so a cold build does not open a connection.
import { getDb } from "../../lib/db/client";
import type { ToolDeps } from "../../lib/agent/tools";
import { getBill } from "../../lib/sources/congress";
import { getReceipts } from "../../lib/sources/fec";
import { getFiling, searchFilings } from "../../lib/sources/lda";

export const toolDeps = (): ToolDeps => ({
  db: getDb(),
  sources: { searchFilings: (q, o) => searchFilings(q, { maxPages: 2, ...o }), getFiling: (u) => getFiling(u), getBill: (b) => getBill(b), getReceipts: (q) => getReceipts(q) },
});
