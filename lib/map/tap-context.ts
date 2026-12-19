// What a tap sends the model: the tapped node's filed records (from the record cache, fetched through the source clients on a
// miss) and Phase 0's tap shape (scripts/phase0/mdl/tap.mjs), with Phase 1 typed ids and lda:<uuid> refs (decision 019).
// The existing map is the server's saved, checked map, never the browser's (task 18, ruling 1).
import { and, desc, eq, like, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { investigationNodes, investigations, nodes, sourceRecords, syncRuns } from "@/lib/db/schema";
import type { RecordRef } from "@/lib/domain";
import { parseNodeId } from "@/lib/domain";
import { filingView, searchLobbying, type ToolSources } from "@/lib/agent/tools";
import { TAP_MAX_NEW_NODES } from "@/lib/openui/caps";
import type { ChatMessage } from "@/lib/model/gateway";
import { getRecords, type SourceRecord } from "@/lib/records/cache";
import type { CongressBill } from "@/lib/sources/congress";
import { applyAmendments, billMatches, type LdaFiling, type LdaFilingQuery } from "@/lib/sources/lda";
import { billRef } from "./check-link";
import { billRecordRef } from "./bill-node";

/** The MapNode statements of what is already on the map, as lang-core text. */
export type MapProgram = string;
export type SavedMap = { program: MapProgram; nodeIds: readonly string[] };

const MAX_RECORDS_SENT = 40;
const q = (s: string): string => JSON.stringify(s);

/** A statement name made from the content, so a tap never reuses a name the first answer's program already holds. */
export const nodeKey = (id: string): string => `tn_${id.replace(/[^A-Za-z0-9_]/g, "_")}`;

/** The investigation's saved map, or null when it is not this owner's (or does not exist). One query: owner and nodes together. */
export async function savedMap(db: Db, owner: string, investigationId: string): Promise<SavedMap | null> {
  const rows = await db
    .select({ id: nodes.id, kind: nodes.schema, name: nodes.name, tier: nodes.tier })
    .from(investigations)
    .leftJoin(investigationNodes, eq(investigationNodes.investigationId, investigations.id))
    .leftJoin(nodes, eq(nodes.id, investigationNodes.nodeId))
    .where(and(eq(investigations.id, investigationId), eq(investigations.owner, owner)))
    .orderBy(nodes.id);
  if (rows.length === 0) return null;
  const saved = rows.flatMap((r) => (r.id === null ? [] : [{ id: r.id, kind: r.kind as string, name: r.name as string, tier: r.tier }]));
  const lines = saved.map((r) => `${nodeKey(r.id)} = MapNode(${q(r.id)}, ${q(r.kind)}, ${q(r.name)}, null, ${q(r.tier === "ground_truth" ? "ground_truth" : "tentative")})`);
  const program = [...lines, `map = MapCanvas([${saved.map((r) => nodeKey(r.id)).join(", ")}], [])`].join("\n");
  return { program, nodeIds: saved.map((r) => r.id) };
}


type Row = typeof sourceRecords.$inferSelect;
const toRecord = (r: Row): SourceRecord => ({ ref: r.ref as SourceRecord["ref"], source: "lda", nativeId: r.recordId, url: r.url, fetchedAt: r.fetchedAt.toISOString(), payload: r.payload });

/** Cached lobbying filings that name this node: by filed id for a client, registrant or lobbyist; by the bill's own number for a bill. All of them, never cut. */
export async function cachedFor(db: Db, node: string): Promise<readonly SourceRecord[]> {
  const p = parseNodeId(node);
  if (!p) return [];
  // Filings only: the lda source also caches client records (lda:client:<id>), whose payload names a registrant too.
  const lda = and(eq(sourceRecords.source, "lda"), sql`${sourceRecords.payload} ? 'filing_uuid'`);
  const id = Number(p.identifier);
  let rows: Row[] = [];
  if ((p.kind === "client" || p.kind === "registrant") && Number.isInteger(id)) {
    rows = await db.select().from(sourceRecords).where(and(lda, sql`${sourceRecords.payload}->${p.kind}->>'id' = ${String(id)}`));
  } else if (p.kind === "lobbyist" && Number.isInteger(id)) {
    rows = await db.select().from(sourceRecords).where(and(lda, sql`jsonb_path_exists(${sourceRecords.payload}, '$.lobbying_activities[*].lobbyists[*].lobbyist ? (@.id == $id)', ${JSON.stringify({ id })}::jsonb)`));
  } else if (p.kind === "bill") {
    const b = billRef(p.identifier);
    if (!b) return [];
    // Checked against the bill's own record when it is cached: a filing whose period ended before the bill was introduced, or
    // whose text ties the number to another Act, is not one of its filings (review C1).
    const bill = (await getRecords(db, [billRecordRef(b)])).get(billRecordRef(b));
    const facts = bill?.source === "congress" ? (bill.payload as CongressBill) : undefined;
    const held = await getRecords(db, await billSearchRefs(db, b.congress, `${b.type}${b.number}`));
    return [...held.values()].filter((r) => r.source === "lda" && typeof (r.payload as LdaFiling).filing_uuid === "string" && billMatches(r.payload as LdaFiling, b, facts));
  }
  return rows.map(toRecord);
}

/**
 * The filings this bill's own saved searches hold (quality review 5): the refs in the newest finished run of each bill-search key
 * that names the bill in this Congress ("bills-newest/119/s1367+hr2794/NO FAKES Act", older "bills-all/..." keys too), fetched by
 * ref (the unique index) instead of scanning every cached filing's text. ponytail: sync_runs is one small row per query and has
 * no index on `query`; a filing only a client's or firm's search found is no longer counted for the bill. An index or a
 * bill-to-filing table would need a migration.
 */
async function billSearchRefs(db: Db, congress: number, bill: string): Promise<RecordRef[]> {
  const runs = await db
    .select({ query: syncRuns.query, refs: syncRuns.refs })
    .from(syncRuns)
    .where(and(eq(syncRuns.source, "lda"), eq(syncRuns.status, "ok"), like(syncRuns.query, `bills%/${congress}/%`)))
    .orderBy(desc(syncRuns.startedAt));
  const newest = new Map<string, readonly RecordRef[]>();
  for (const r of runs) {
    const names = r.query.split("/")[2]?.split("+") ?? [];
    const refs = (r.refs as { refs?: unknown } | null)?.refs;
    if (!names.includes(bill) || newest.has(r.query) || !Array.isArray(refs)) continue;
    newest.set(r.query, refs.filter((x): x is RecordRef => typeof x === "string"));
  }
  return [...new Set([...newest.values()].flat())];
}

/** The source query that would fetch this node's filings; only the filters Phase 0 verified. */
function queryFor(node: string): LdaFilingQuery | null {
  const p = parseNodeId(node);
  const id = Number(p?.identifier);
  if (!p || !Number.isInteger(id)) return null;
  if (p.kind === "client") return { client_id: id };
  if (p.kind === "registrant") return { registrant_id: id };
  return null;
}

const NO_RECORDS_TEXT = "Records: none found for this node. Write no new statements; the app shows NoRecords for it and draws nothing.";
const postedOf = (r: SourceRecord): string => String((r.payload as LdaFiling).dt_posted ?? "");
/** Newest filing first, then by uuid: the same node always sends the same records in the same order. */
const byDateThenUuid = (a: SourceRecord, b: SourceRecord): number => postedOf(b).localeCompare(postedOf(a)) || a.nativeId.localeCompare(b.nativeId);

/** Data rule 2: a report an amendment replaced is left out before any count; the amendment carries what it replaced (`amends`). */
function cleaned(records: readonly SourceRecord[]): SourceRecord[] {
  const kept = new Map(applyAmendments(records.map((r) => r.payload as LdaFiling)).map((f) => [f.filing_uuid, f]));
  return records.flatMap((r) => {
    const f = kept.get((r.payload as LdaFiling).filing_uuid);
    return f ? [{ ...r, payload: f }] : [];
  });
}

export type TapDeps = { sources?: ToolSources };
/** A node's filings as the model is sent them. ok: records found; none: the source answered with nothing; could_not_check: we did not look, or it did not answer. */
export type NodeRecords = {
  status: "ok" | "none" | "could_not_check";
  source: "lda";
  retryAfterSec?: number;
  /** At most 40, newest first then by uuid. */
  records: readonly SourceRecord[];
  /** How many filings the cache holds for the node; more than records.length when the list was cut. */
  total?: number;
  /** The records as the model reads them (filingView JSON, with the cut note), or the "none found" line. */
  text: string;
};
export type TapContext = Omit<NodeRecords, "text"> & { messages: ChatMessage[] };

/** The node's filings: the record cache first, the source on a miss (verified queries only). Shared by the tap and the panel (decision 020). */
export async function nodeRecords(db: Db, node: string, deps: TapDeps = {}): Promise<NodeRecords> {
  let records = await cachedFor(db, node);
  let status: NodeRecords["status"] = "ok";
  let retryAfterSec: number | undefined;
  if (records.length === 0) {
    const query = queryFor(node);
    if (!query || !deps.sources) {
      status = "could_not_check"; // no verified way to look this node up: that is "we did not look", never "no records"
    } else {
      const r = await searchLobbying(query, { db, sources: deps.sources });
      if (r.status === "could_not_check") {
        status = "could_not_check";
        retryAfterSec = r.retryAfterSec;
      } else {
        records = await cachedFor(db, node);
        if (records.length === 0) status = "none";
      }
    }
  }
  const ordered = cleaned(records).sort(byDateThenUuid);
  const sent = ordered.slice(0, MAX_RECORDS_SENT);
  const views = sent.map((r) => filingView(r.payload as LdaFiling, r.ref));
  const cut = ordered.length > sent.length ? `\nThe list was cut: showing the ${sent.length} most recent of ${ordered.length} records. Say nothing about the rest.` : "";
  const text = sent.length === 0
    ? NO_RECORDS_TEXT
    : `Records for this node (the record cache, newest first, JSON; ref is each record's ID and is what a MapLink cites):\n${JSON.stringify(views)}${cut}`;
  return { status, source: "lda", ...(retryAfterSec !== undefined ? { retryAfterSec } : {}), records: sent, total: ordered.length, text };
}

export async function tapContext(db: Db, node: string, existing: MapProgram, deps: TapDeps = {}): Promise<TapContext> {
  const { text, ...found } = await nodeRecords(db, node, deps);
  const tap =
    `Action: go deeper. The person tapped node "${node}". Expand from this node: add the new nodes and links the records support. ` +
    `Output only new or changed statements, at most ${TAP_MAX_NEW_NODES} new nodes.`;
  return {
    ...found,
    messages: [
      { role: "user", content: text },
      { role: "assistant", content: existing },
      { role: "user", content: tap },
    ],
  };
}
