// The tools that work on saved filings rather than on a source: the typed links a filing shows, the six hunts, and a saved lead.
import type { Db } from "@/lib/db/client";
import { nodeId, type NodeId, type Relationship } from "@/lib/domain";
import { runHunts } from "@/lib/hunts";
import { flatten } from "@/lib/hunts/parse";
import { saveLeads } from "@/lib/leads/store";
import { raiseLeads } from "@/lib/leads/raise";
import { leadWithSteps, runLeadChecks, type LeadWithSteps } from "@/lib/leads/steps";
import { billRef, checkLink } from "@/lib/map/check-link";
import { billNodeId, billRecordRef } from "@/lib/map/bill-node";
import type { CongressBill } from "@/lib/sources/congress";
import { getRecords, refFor, type SourceRecord } from "@/lib/records/cache";
import { billsIn, congressOf, type LdaFiling, type LdaFilingQuery } from "@/lib/sources/lda";
import { searchLobbying, type ToolDeps } from "./tools";

const MAX_LEADS_RETURNED = 12;

async function cachedFilings(db: Db, uuids: readonly string[]): Promise<{ records: readonly SourceRecord[]; missing: readonly string[] }> {
  const refs = uuids.map((u) => refFor("lda", u));
  const have = await getRecords(db, refs);
  return { records: refs.flatMap((r) => (have.has(r) ? [have.get(r) as SourceRecord] : [])), missing: uuids.filter((_, i) => !have.has(refs[i] as never)) };
}

/** Bills a filing's own text names ("S. 1367", "H.R. 2794"), in the Congress its filing year falls in. */
const billsNamed = (f: LdaFiling): readonly NodeId[] => {
  const congress = congressOf(f.filing_year);
  const text = (f.lobbying_activities ?? []).map((a) => `${a.description ?? ""}`).join("\n");
  return billsIn(text).map((b) => billNodeId({ ...b, congress }) as NodeId);
};

export type LinkCandidate = { from: string; to: string; relationship: Relationship; recordRef: string; verdict: "solid" | "dashed" | "dropped"; reason?: string };

/** The links each cached filing can back, already run through the same check the server applies to the model's own lines. */
export async function getLinks(db: Db, uuids: readonly string[]) {
  const { records, missing } = await cachedFilings(db, uuids);
  const out: LinkCandidate[] = [];
  // Each named bill's own record, for its introduction date and title (review C1); one read for all of them.
  const billIds = [...new Set(records.flatMap((r) => billsNamed(r.payload as LdaFiling)))];
  const billRecords = await getRecords(db, billIds.flatMap((id) => {
    const b = billRef(id.slice(5));
    return b ? [billRecordRef(b)] : [];
  }));
  const factsOf = (id: string): CongressBill | null => {
    const b = billRef(id.slice(5));
    const r = b ? billRecords.get(billRecordRef(b)) : undefined;
    return r?.source === "congress" ? (r.payload as CongressBill) : null;
  };
  for (const rec of records) {
    const f = rec.payload as LdaFiling;
    if (f.registrant?.id == null || f.client?.id == null) continue;
    const [reg, cli] = [nodeId("registrant", String(f.registrant.id)), nodeId("client", String(f.client.id))];
    const pairs: [NodeId, NodeId, Relationship][] = [[reg, cli, "hired"]];
    for (const b of billsNamed(f)) pairs.push([cli, b, "lobbied_on"]);
    for (const a of f.lobbying_activities ?? []) {
      for (const l of (a as { lobbyists?: { lobbyist?: { id?: number } }[] }).lobbyists ?? []) {
        if (l.lobbyist?.id !== undefined) pairs.push([cli, nodeId("lobbyist", String(l.lobbyist.id)), "lists_lobbyist"]);
      }
    }
    for (const [from, to, relationship] of pairs) {
      const v = checkLink({ from, to, relationship, recordRef: rec.ref }, rec, to.startsWith("bill:") ? factsOf(to) : undefined);
      out.push({ from, to, relationship, recordRef: rec.ref, verdict: v.verdict, ...(v.verdict === "dropped" ? { reason: v.reason } : v.verdict === "dashed" ? { reason: v.why } : {}) });
    }
  }
  return { status: "ok" as const, links: out, notInCache: missing };
}

/** Runs the six hunts over filings already fetched, saves what they raise, and runs each lead's checks. */
/** The hunts over cached filings, raised but not saved. Deterministic: the same filings always raise the same lead ids. */
async function raiseOver(db: Db, uuids: readonly string[]) {
  const { records, missing } = await cachedFilings(db, uuids);
  const tables = flatten(records.map((r) => r.payload as LdaFiling));
  const { rows, notRun } = runHunts({ filings: tables.filings, activities: tables.activities, foreign: tables.foreign });
  const raised = raiseLeads(rows, { filings: tables.filings, activities: tables.activities });
  return { records, missing, tables, notRun, raised };
}

/** The lead ids a run_hunts over these filings raises: what a request whose agent ran that call may show (decision 017). */
export async function leadIdsFor(db: Db, uuids: readonly string[]): Promise<ReadonlySet<string>> {
  return new Set((await raiseOver(db, uuids)).raised.map((l) => l.id));
}

export async function runHuntsTool(db: Db, uuids: readonly string[]) {
  const { records, missing, tables, notRun, raised } = await raiseOver(db, uuids);
  if (records.length === 0) return { status: "none" as const, notInCache: missing, leads: [] as readonly LeadWithSteps[] };
  await saveLeads(db, raised);
  const ctx = { filings: tables.filings, activities: tables.activities };
  // Leads are separate rows: their checks run side by side (Task 29: one after another took 7 s live); each lead's own stay in order.
  const leads: readonly LeadWithSteps[] = await Promise.all(raised.slice(0, MAX_LEADS_RETURNED).map((lead) => runLeadChecks(db, ctx, lead)));
  return {
    status: "ok" as const,
    hunted: records.length,
    notRun,
    notInCache: missing,
    leadCount: raised.length,
    leads,
    note: "Copy a lead's id, headline and check questions exactly. Never write a lead of your own.",
  };
}

/** run_hunts' own input limit (agent/tools/run_hunts.ts); lib/ask/eve-events.ts reads the same number back. */
export const MAX_HUNTED = 40;
const HUNTS_FAILED = { status: "failed" as const, note: "The lead hunts did not run on these filings. Show no lead." };

/**
 * search_lobbying for the agent: the filings, and the hunts over the first MAX_HUNTED of them, in one tool call (Task 29: a
 * separate run_hunts step cost a model step of about 5 s spent writing the uuids back). `filingUuids` says what was hunted, so
 * the route knows which leads this request may show. Hunts that fail leave the filings standing and supply no lead.
 */
export async function searchAndHunt(q: LdaFilingQuery, d: ToolDeps, hunt: typeof runHuntsTool = runHuntsTool) {
  const found = await searchLobbying(q, d);
  if (found.status !== "ok") return found;
  const filingUuids = found.records.slice(0, MAX_HUNTED).map((r) => r.ref.replace(/^lda:/, ""));
  try {
    return { ...found, hunts: { ...(await hunt(d.db, filingUuids)), filingUuids } };
  } catch (e) {
    console.error(`search_lobbying: the hunts failed (${e instanceof Error ? e.constructor.name : typeof e})`);
    return { ...found, hunts: HUNTS_FAILED };
  }
}

export async function getLeadTool(db: Db, id: string) {
  const l = await leadWithSteps(db, id);
  return l ? { status: "ok" as const, ...l } : { status: "none" as const };
}
