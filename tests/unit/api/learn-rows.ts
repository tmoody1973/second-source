// The 277 real lda.gov forms that name S. 1367 (lib/learn/no-fakes.json, read 2026-12-17), as the fact rows the bill load gives.
// selfFiled comes from the kind: only a filer that lobbies for itself reports expenses.
import data from "@/lib/learn/no-fakes.json";
import type { RecordRef } from "@/lib/domain";
import type { FactRow } from "@/lib/panel/facts";

const N: Record<string, number> = { Q1: 1, Q2: 2, Q3: 3, Q4: 4 };

export const BILL_ROWS: FactRow[] = data.names.flatMap((n) =>
  n.reports.map((r): FactRow => {
    const year = Number(r.period.slice(3));
    const usd = r.amount === null || r.amount === "" ? null : Number(r.amount);
    return {
      ref: `lda:${r.uuid}` as RecordRef,
      date: r.posted.slice(0, 10),
      year,
      period: r.period,
      periodKey: year * 10 + (N[r.period.slice(0, 2)] ?? 0),
      typeCode: r.period.slice(0, 2),
      typeWords: "Report",
      noActivity: false,
      replaces: 0,
      firm: { id: r.filerId, name: r.filer },
      client: { id: r.clientId, name: n.name },
      amountUsd: usd,
      amountKind: usd === null ? null : (r.kind as "income" | "expenses"),
      onBehalfOf: false,
      selfFiled: r.kind === "expenses",
      lobbyists: [],
    };
  }),
);
