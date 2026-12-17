// A node's cached filings as the rows panelFacts counts: amendments applied with the app's own rule (lib/sources/lda.ts
// applyAmendments, the same one the searches use), amounts read with amountOf (whole filing, all issues).
import type { RecordRef } from "@/lib/domain";
import type { SourceRecord } from "@/lib/records/cache";
import { amountOf, applyAmendments, type LdaFiling } from "@/lib/sources/lda";
import type { FactRow, Party } from "./facts";

const PERIODS: Readonly<Record<string, { label: string; n: number }>> = {
  first_quarter: { label: "Q1", n: 1 },
  second_quarter: { label: "Q2", n: 2 },
  third_quarter: { label: "Q3", n: 3 },
  fourth_quarter: { label: "Q4", n: 4 },
  mid_year: { label: "Mid-year", n: 2 },
  year_end: { label: "Year-end", n: 4 },
};

/** The filing type in the words lda.gov's own type list uses (tests/fixtures/lda/filing-types.json), shortened. */
export function typeWords(code: string): string {
  const c = code.toUpperCase();
  const t = c === "YY" ? c : c.replace(/Y$/, ""); // a trailing Y is "no activity", except in YY (year-end)
  if (t === "RR") return "Registration";
  if (t === "RA") return "Registration amendment";
  if (/^Q[1-4]$|^MM$|^YY$/.test(t)) return "Report";
  if (/^[1-4MY]A$/.test(t)) return "Amendment";
  if (/^[1-4MY]T$/.test(t)) return "Termination";
  if (/^[1-4MY]@$/.test(t)) return "Termination amendment";
  return code;
}

const OBO = /\b(OBO|ON BEHALF OF)\b/i;

const party = (p: { id: number; name?: string } | undefined): Party | null => (p && Number.isInteger(p.id) ? { id: p.id, name: p.name ?? String(p.id) } : null);

function lobbyistsOf(f: LdaFiling): Party[] {
  const seen = new Map<number, Party>();
  for (const a of f.lobbying_activities ?? []) {
    for (const l of (a as { lobbyists?: { lobbyist?: { id?: number; first_name?: string; last_name?: string } }[] }).lobbyists ?? []) {
      const id = l.lobbyist?.id;
      if (typeof id === "number" && !seen.has(id)) seen.set(id, { id, name: `${l.lobbyist?.first_name ?? ""} ${l.lobbyist?.last_name ?? ""}`.trim() || String(id) });
    }
  }
  return [...seen.values()];
}

export function factRow(f: LdaFiling, ref: RecordRef): FactRow {
  const p = f.filing_period ? PERIODS[f.filing_period] : undefined;
  const amount = amountOf(f);
  return {
    ref,
    date: typeof f.dt_posted === "string" && f.dt_posted.length >= 10 ? f.dt_posted.slice(0, 10) : null,
    year: f.filing_year,
    period: p ? `${p.label} ${f.filing_year}` : null,
    periodKey: p ? f.filing_year * 10 + p.n : null,
    typeCode: f.filing_type,
    typeWords: typeWords(f.filing_type),
    noActivity: /Y$/i.test(f.filing_type) && f.filing_type.toUpperCase() !== "YY",
    replaces: f.amends?.length ?? 0,
    firm: party(f.registrant),
    client: party(f.client),
    amountUsd: amount.usd !== null && Number.isFinite(amount.usd) ? amount.usd : null,
    amountKind: amount.usd !== null && Number.isFinite(amount.usd) ? amount.kind : null,
    onBehalfOf: OBO.test(f.client?.name ?? ""),
    ...(typeof f.client?.client_self_select === "boolean" ? { selfFiled: f.client.client_self_select } : {}),
    lobbyists: lobbyistsOf(f),
  };
}

/** The node's records as fact rows, newest first: a filing an amendment replaced is left out, so its amount is counted once. */
export function factRows(records: readonly SourceRecord[]): FactRow[] {
  const refOf = new Map(records.map((r) => [(r.payload as LdaFiling).filing_uuid, r.ref]));
  return applyAmendments(records.map((r) => r.payload as LdaFiling)).flatMap((f) => {
    const ref = refOf.get(f.filing_uuid);
    return ref ? [factRow(f, ref)] : [];
  });
}
