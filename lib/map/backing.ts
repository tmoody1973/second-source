// Rules review I8 (rule 8): what a record on file calls a box's id, or null when no record backs it. A box the model writes is
// drawn, and saved app-wide, only under this name (lib/map/check-stream.ts). Clients, firms and lobbyists are named by a cached
// filing, a bill by its Congress.gov record (or by the number its id carries), a member by the bundled
// roster, an FEC committee by a cached receipt. A Senate committee is backed by the Senate roster's own list of committee codes and
// takes the roster's name (decision 058); House, joint and sub-committees have no record source, so none is backed.
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { parseNodeId } from "@/lib/domain";
import { sourceRecords } from "@/lib/db/schema";
import { getRecords } from "@/lib/records/cache";
import type { CongressBill } from "@/lib/sources/congress";
import { billLabel } from "@/lib/sources/lda";
import { byBioguide, load } from "@/lib/sources/legislators";
import { billRecordRef } from "./bill-node";
import { committeeName } from "@/lib/member/roster";
import { billRef } from "./check-link";

/** A Senate full committee's thomas code: S plus three letters. Subcommittees (digits), House (H) and joint (J) codes do not match. */
const SENATE_COMMITTEE = /^S[A-Z]{3}$/;

type Lobbyist = { id?: number; first_name?: string; last_name?: string };
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/** One filing's payload that names this party id; ponytail: an unindexed JSON filter with LIMIT 1, as tap-context's cachedFor. */
async function oneFiling(db: Db, where: ReturnType<typeof sql>): Promise<Record<string, unknown> | null> {
  const [r] = await db.select({ payload: sourceRecords.payload }).from(sourceRecords).where(and(eq(sourceRecords.source, "lda"), sql`${sourceRecords.payload} ? 'filing_uuid'`, where)).limit(1);
  return (r?.payload as Record<string, unknown> | undefined) ?? null;
}

async function nameOf(db: Db, id: string): Promise<string | null> {
  const p = parseNodeId(id);
  if (!p) return null;
  const n = Number(p.identifier);
  switch (p.kind) {
    case "client":
    case "registrant": {
      if (!Number.isInteger(n)) return null;
      const f = await oneFiling(db, sql`${sourceRecords.payload}->${p.kind}->>'id' = ${String(n)}`);
      return text((f?.[p.kind] as { name?: unknown } | undefined)?.name);
    }
    case "lobbyist": {
      if (!Number.isInteger(n)) return null;
      const f = await oneFiling(db, sql`jsonb_path_exists(${sourceRecords.payload}, '$.lobbying_activities[*].lobbyists[*].lobbyist ? (@.id == $id)', ${JSON.stringify({ id: n })}::jsonb)`);
      const all = ((f?.lobbying_activities as { lobbyists?: { lobbyist?: Lobbyist }[] }[] | undefined) ?? []).flatMap((a) => a.lobbyists ?? []);
      const l = all.find((x) => x.lobbyist?.id === n)?.lobbyist;
      return l ? text(`${l.first_name ?? ""} ${l.last_name ?? ""}`) : null;
    }
    case "bill": {
      const b = billRef(p.identifier);
      if (!b) return null;
      const rec = (await getRecords(db, [billRecordRef(b)])).get(billRecordRef(b));
      // A bill's id is its Congress.gov identifier: its box is named from the id (and its record's title when cached), never the
      // model's words. ponytail: it is not dropped when uncached, since the filings that name a companion bill are what drew it.
      return rec?.source === "congress" ? `${billLabel(b)} ${text((rec.payload as CongressBill).title) ?? ""}`.trim() : billLabel(b);
    }
    case "member": {
      await load();
      return text(byBioguide(p.identifier)?.name);
    }
    case "committee":
      return SENATE_COMMITTEE.test(p.identifier) ? committeeName(p.identifier) : null;
    case "fec_committee": {
      const [r] = await db.select({ payload: sourceRecords.payload }).from(sourceRecords).where(and(eq(sourceRecords.source, "fec"), sql`${sourceRecords.payload}->>'committee_id' = ${p.identifier}`)).limit(1);
      return text((r?.payload as { committee_name?: unknown } | undefined)?.committee_name);
    }
    default:
      return null;
  }
}

/** One answer's lookup, each id read once. */
export function recordBacking(db: Db): (id: string) => Promise<string | null> {
  const seen = new Map<string, Promise<string | null>>();
  return (id) => {
    const hit = seen.get(id);
    if (hit) return hit;
    const p = nameOf(db, id);
    seen.set(id, p);
    return p;
  };
}
