import { createHash } from "node:crypto";
import { nodeId, type NodeId, type RecordRef } from "@/lib/domain";
import type { HuntRow, PatternId } from "@/lib/hunts";
import { pyStrip } from "@/lib/hunts/common";
import type { ActivityRow, FilingRow } from "@/lib/hunts/parse";
import { ref } from "@/lib/checks/shared";
import type { Lead } from "@/lib/checks/types";
import { headlineFor, PLAIN_NAMES } from "./headline";

export type RaiseTables = { filings: readonly FilingRow[]; activities?: readonly ActivityRow[] };

/** A valid version-5-shaped uuid from sha256(patternId + newline + the row as JSON with sorted keys). */
export function leadIdFor(patternId: PatternId, row: Readonly<Record<string, string>>): string {
  const canonical = JSON.stringify(Object.fromEntries(Object.entries(row).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))));
  const h = createHash("sha256").update(`${patternId}\n${canonical}`).digest("hex");
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

type ByFiling = ReadonlyMap<string, readonly ActivityRow[]>;

/** Activity rows grouped by filing, built once per raiseLeads call. ponytail: was a scan of every activity per revolving-door row. */
function byFiling(activities: readonly ActivityRow[] | undefined): ByFiling | undefined {
  if (!activities) return undefined;
  const out = new Map<string, ActivityRow[]>();
  for (const a of activities) {
    const list = out.get(a.filing_uuid);
    if (list) list.push(a); // local to this build; nothing outside sees it until it is returned read-only
    else out.set(a.filing_uuid, [a]);
  }
  return out;
}

function lobbyistId(filingUuid: string, name: string, activities: ByFiling | undefined): string | null {
  if (!activities) return null;
  const ids = new Set<string>();
  for (const a of activities.get(filingUuid) ?? []) {
    if (a.lobbyist_id !== "" && pyStrip(`${a.lobbyist_first_name} ${a.lobbyist_last_name}`) === name) ids.add(a.lobbyist_id);
  }
  return ids.size === 1 ? [...ids][0] : null;
}

/** Rule 3: a subject is always a filed identifier, never a name. */
function subjectOf(h: HuntRow, f: FilingRow, activities: ByFiling | undefined): NodeId {
  switch (h.patternId) {
    case "one_shot_whale":
    case "foreign_principal":
      return nodeId("client", f.client_id);
    case "revolving_door": {
      const id = lobbyistId(h.filingUuid, h.row.lobbyist ?? "", activities);
      return id ? nodeId("lobbyist", id) : nodeId("registrant", f.registrant_id);
    }
    default:
      return nodeId("registrant", f.registrant_id);
  }
}

/** One open lead per hunt row. No verdict is set here; verdict() is the only place that sets one. */
export function raiseLeads(rows: readonly HuntRow[], tables: RaiseTables): readonly Lead[] {
  const byUuid = new Map(tables.filings.map((f) => [f.filing_uuid, f]));
  const activities = byFiling(tables.activities);
  return rows.map((h) => {
    const f = byUuid.get(h.filingUuid);
    if (!f) throw new Error(`Hunt row cites filing ${h.filingUuid}, which is not in the filings table`);
    const paired = h.patternId === "slip" && h.row.kind === "amendment_pair" && h.row.paired_filing_uuid ? [ref(h.row.paired_filing_uuid)] : [];
    const evidenceRefs: readonly RecordRef[] = [ref(h.filingUuid), ...paired];
    return {
      id: leadIdFor(h.patternId, h.row),
      patternId: h.patternId,
      plainName: PLAIN_NAMES[h.patternId],
      headline: headlineFor(h.patternId, h.row),
      subjectNodeId: subjectOf(h, f, activities),
      evidenceRefs,
      status: "open",
      row: h.row,
    };
  });
}
