// The figures a tapped box's panel may show (decision 021), computed in code from the node's filings, never by the model.
// Pure and free of server imports: a later task re-runs panelFacts in the browser over the same rows, filtered by a date
// range and a minimum amount, with no model call. A figure whose inputs are missing is absent (null or omitted), never 0.
import type { RecordRef } from "@/lib/domain";

export type Party = { readonly id: number; readonly name: string };

/** One filing as the panel counts it. Amendments are already applied: a row that an amendment replaced is not here. */
export type FactRow = {
  readonly ref: RecordRef;
  /** dt_posted, YYYY-MM-DD; null when the filing carries none. */
  readonly date: string | null;
  readonly year: number;
  /** "Q1 2026", "Mid-year 2026"; null when the filing names no period. */
  readonly period: string | null;
  /** Sort key for the period: year * 10 + period number (Q1 = 1 ... Q4 = 4, mid-year 2, year-end 4). */
  readonly periodKey: number | null;
  readonly typeCode: string;
  /** What the filing type says, in words: "Registration", "Report", "Amendment", "Termination". */
  readonly typeWords: string;
  readonly noActivity: boolean;
  /** How many earlier filings this amendment replaces (0 for anything else). */
  readonly replaces: number;
  readonly firm: Party | null;
  readonly client: Party | null;
  /** Income or expenses as filed, whole filing, all issues; null when the filing gives no amount. */
  readonly amountUsd: number | null;
  readonly amountKind: "income" | "expenses" | null;
  /** The client reads "A on behalf of B" or "OBO" (decision 012). */
  readonly onBehalfOf: boolean;
  /** The filing's client_self_select: the registrant files for itself. Absent on rows built before Task 32a. */
  readonly selfFiled?: boolean;
  readonly lobbyists: readonly Party[];
};

export type SubjectKind = "registrant" | "client" | "lobbyist" | "bill";

export type Sum = { readonly total: number; readonly refs: readonly RecordRef[] };
export type PartyTotal = { readonly id: number; readonly name: string; readonly filings: number; readonly total: number | null; readonly refs: readonly RecordRef[] };
export type PeriodTotal = { readonly label: string; readonly key: number; readonly total: number; readonly refs: readonly RecordRef[] };

export type Facts = {
  readonly subject: SubjectKind;
  readonly filings: { readonly count: number; readonly refs: readonly RecordRef[] };
  readonly span: { readonly from: string; readonly to: string } | null;
  readonly latest: { readonly date: string; readonly ref: RecordRef } | null;
  readonly clients: number;
  readonly firms: number;
  /** Counted amounts; null when no counted filing gives one. */
  readonly dollars: (Sum & { readonly reports: number }) | null;
  /** "On behalf of" amounts kept out of `dollars` (decision 012); null when there are none or they are counted. */
  readonly subcontracts: Sum | null;
  readonly byPeriod: readonly PeriodTotal[];
  readonly byClient: readonly PartyTotal[];
  readonly byFirm: readonly PartyTotal[];
  /**
   * Filings that repeat another's amount for the same firm, client, period and kind, with no amendment between them: each
   * amount is counted once (the earliest-posted), and `extra` lists the rest. They stay in every list of filings. Null if none.
   */
  readonly repeats: { readonly groups: number; readonly filings: number; readonly extra: readonly RecordRef[] } | null;
  /**
   * The rows were cut (nodeRecords sends at most 40): every figure covers `shown` of `total`. `kept` is set when the dials
   * filtered those `shown` rows: the figures then cover `kept` of the `shown` most recent (review I1).
   */
  readonly cut: { readonly shown: number; readonly total: number; readonly kept?: number } | null;
};

/** A subcontract's amount counts on the firm's own screen (it is that firm's income); everywhere else it stays out (decision 012). */
export const countsSubcontracts = (subject: SubjectKind): boolean => subject === "registrant";

/** The fields the counting rules read: a map line's filed facts (lib/map/layout.ts) are counted with the same rules. */
export type CountedRow = Pick<FactRow, "ref" | "date" | "period" | "firm" | "client" | "amountUsd" | "amountKind" | "onBehalfOf">;

const counted = (r: CountedRow, subject: SubjectKind, extra: ReadonlySet<RecordRef>): boolean =>
  r.amountUsd !== null && !extra.has(r.ref) && (countsSubcontracts(subject) || !r.onBehalfOf);

/** Same filed ids, period, kind and amount: one amount reported twice (Task 22 fix 1). A different amount never merges. */
function repeatsOf(rows: readonly CountedRow[]): Facts["repeats"] {
  const groups = new Map<string, CountedRow[]>();
  for (const r of rows) {
    if (r.amountUsd === null || !r.firm || !r.client || r.period === null) continue;
    const k = [r.firm.id, r.client.id, r.period, r.amountKind, Math.round(r.amountUsd * 100)].join("|");
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const sets = [...groups.values()].filter((g) => g.length > 1);
  if (sets.length === 0) return null;
  const extra = sets.flatMap((g) => [...g].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.ref.localeCompare(b.ref)).slice(1).map((r) => r.ref));
  return { groups: sets.length, filings: sets.reduce((n, g) => n + g.length, 0), extra };
}

/** The filings whose amount repeats an earlier twin's, and so are not counted again (the dials' review M1 reads them). */
export const repeatExtra = (rows: readonly CountedRow[]): readonly RecordRef[] => repeatsOf(rows)?.extra ?? [];

/** Adds cents as integers, so 0.1 + 0.2 sums the way the filing's figures do. */
export const sum = (rows: readonly CountedRow[]): Sum => ({
  total: rows.reduce((cents, r) => cents + Math.round((r.amountUsd ?? 0) * 100), 0) / 100,
  refs: rows.map((r) => r.ref),
});

function byParty(rows: readonly FactRow[], side: "firm" | "client", subject: SubjectKind, extra: ReadonlySet<RecordRef>): PartyTotal[] {
  const groups = new Map<number, FactRow[]>();
  for (const r of rows) {
    const p = r[side];
    if (p) groups.set(p.id, [...(groups.get(p.id) ?? []), r]);
  }
  return [...groups.values()]
    .map((g) => {
      const p = g[0]?.[side] as Party;
      const money = g.filter((r) => counted(r, subject, extra));
      return { id: p.id, name: p.name, filings: g.length, total: money.length > 0 ? sum(money).total : null, refs: g.map((r) => r.ref) };
    })
    .sort((a, b) => (b.total ?? -1) - (a.total ?? -1) || b.filings - a.filings || a.name.localeCompare(b.name));
}

function byPeriod(rows: readonly FactRow[]): PeriodTotal[] {
  const groups = new Map<number, FactRow[]>();
  for (const r of rows) if (r.periodKey !== null) groups.set(r.periodKey, [...(groups.get(r.periodKey) ?? []), r]);
  return [...groups.entries()].sort(([a], [b]) => a - b).map(([key, g]) => ({ label: g[0]?.period ?? "", key, ...sum(g) }));
}

/** The rows whose amounts the dollar figures add up: an amount, not a repeat of another filing's, and not "on behalf of" off the firm's own screen. */
export const countedRows = <R extends CountedRow>(rows: readonly R[], subject: SubjectKind): R[] => {
  const extra = new Set(repeatsOf(rows)?.extra ?? []);
  return rows.filter((r) => counted(r, subject, extra));
};

export function panelFacts(rows: readonly FactRow[], subject: SubjectKind, cut: Facts["cut"] = null): Facts {
  const dated = rows.flatMap((r) => (r.date ? [{ date: r.date, ref: r.ref }] : [])).sort((a, b) => a.date.localeCompare(b.date) || a.ref.localeCompare(b.ref));
  const repeats = repeatsOf(rows);
  const extra = new Set(repeats?.extra ?? []);
  const money = rows.filter((r) => counted(r, subject, extra));
  const subs = countsSubcontracts(subject) ? [] : rows.filter((r) => r.amountUsd !== null && r.onBehalfOf && !extra.has(r.ref));
  const first = dated[0];
  const last = dated[dated.length - 1];
  return {
    subject,
    filings: { count: rows.length, refs: rows.map((r) => r.ref) },
    span: first && last ? { from: first.date, to: last.date } : null,
    latest: last ?? null,
    clients: new Set(rows.flatMap((r) => (r.client ? [r.client.id] : []))).size,
    firms: new Set(rows.flatMap((r) => (r.firm ? [r.firm.id] : []))).size,
    // The refs are every filing behind the total, a repeated one included: both stay visible as sources.
    dollars: money.length > 0 ? { ...sum(money), refs: rows.filter((r) => counted(r, subject, new Set())).map((r) => r.ref), reports: money.length } : null,
    subcontracts: subs.length > 0 ? sum(subs) : null,
    byPeriod: byPeriod(money),
    byClient: byParty(rows, "client", subject, extra),
    byFirm: byParty(rows, "firm", subject, extra),
    repeats,
    cut: cut && cut.total > cut.shown ? cut : null,
  };
}
