import { BOILERPLATE_COLUMNS, boilerplate } from "./boilerplate";
import type { Row } from "./common";
import { FOREIGN_PRINCIPAL_COLUMNS, foreignPrincipals } from "./foreign-principals";
import { ONE_SHOT_WHALE_COLUMNS, oneShotWhales } from "./one-shot-whales";
import { PEER_ANOMALY_COLUMNS, peerAnomalies } from "./peer-anomalies";
import { REVOLVING_DOOR_COLUMNS, revolvingDoor } from "./revolving-door";
import { SLIP_COLUMNS, slips } from "./slips";

export type PatternId = "peer_anomaly" | "one_shot_whale" | "boilerplate" | "slip" | "revolving_door" | "foreign_principal";
export type HuntRow = { patternId: PatternId; filingUuid: string; row: Readonly<Record<string, string>> };
export type HuntTables = { filings: readonly Row[]; activities?: readonly Row[] | null; foreign?: readonly Row[] | null };

type Rows = readonly Readonly<Record<string, unknown>>[];
type Hunt = { needs: readonly ("filings" | "activities")[]; columns: readonly string[]; run: (t: Required<Pick<HuntTables, "filings">> & { activities: readonly Row[]; foreign?: readonly Row[] | null }) => Rows };

// Order mirrors the toolkit's HUNTS table. Every hunt runs with its defaults.
const HUNTS: Readonly<Record<PatternId, Hunt>> = {
  peer_anomaly: { needs: ["filings"], columns: PEER_ANOMALY_COLUMNS, run: (t) => peerAnomalies(t.filings) },
  one_shot_whale: { needs: ["filings"], columns: ONE_SHOT_WHALE_COLUMNS, run: (t) => oneShotWhales(t.filings) },
  boilerplate: { needs: ["activities"], columns: BOILERPLATE_COLUMNS, run: (t) => boilerplate(t.activities, { filings: t.filings }) },
  slip: { needs: ["filings", "activities"], columns: SLIP_COLUMNS, run: (t) => slips(t.filings, t.activities) },
  revolving_door: { needs: ["activities"], columns: REVOLVING_DOOR_COLUMNS, run: (t) => revolvingDoor(t.activities, t.filings) },
  foreign_principal: { needs: ["filings"], columns: FOREIGN_PRINCIPAL_COLUMNS, run: (t) => foreignPrincipals(t.filings, t.foreign) },
};
const ALL = Object.keys(HUNTS) as PatternId[];

/**
 * Run the named hunts (all by default). A hunt whose required table is missing is listed in notRun,
 * never returned as empty: "not run" and "no leads" are different answers.
 */
export function runHunts(tables: HuntTables, which: readonly PatternId[] = ALL): { rows: readonly HuntRow[]; notRun: readonly PatternId[] } {
  const rows: HuntRow[] = [];
  const notRun: PatternId[] = [];
  for (const id of which) {
    const hunt = HUNTS[id];
    if (hunt.needs.some((n) => tables[n] == null)) {
      notRun.push(id);
      continue;
    }
    for (const r of hunt.run({ ...tables, activities: tables.activities ?? [] })) {
      const row = Object.fromEntries(hunt.columns.map((c) => [c, String(r[c] ?? "")]));
      rows.push({ patternId: id, filingUuid: row.filing_uuid ?? "", row });
    }
  }
  return { rows, notRun };
}
