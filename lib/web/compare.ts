// "Check against the filings" (Task 26 part 2): an article's dollar figures and lobbyist names against the records held for one
// node, in code. No model reads the article, and nothing here says an article is right or wrong: MATCHES means the same figure
// appears, IN FILING that the name is listed, NOT IN THESE RECORDS only that the records held here do not show it.
// Ambiguity fails closed: a figure equal only after rounding, or a surname alone, is not a match.
import type { RecordRef } from "@/lib/domain";
import { countedRows, type FactRow, type SubjectKind } from "@/lib/panel/facts";
import { factRows } from "@/lib/panel/rows";
import type { SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";

/** unlinked: the filings hold the same figure, but the article does not name their client or firm beside it. */
export type CheckState = "matches" | "in_filing" | "not_in_records" | "unlinked";
export type CheckRow = {
  readonly kind: "figure" | "person" | "position";
  /** A short verbatim excerpt around the figure or name. */
  readonly article: string;
  /** What the filings say, in words, or what was looked for and not found. */
  readonly filings: string;
  readonly refs: readonly RecordRef[];
  readonly state: CheckState;
};
export type Comparison = { readonly rows: readonly CheckRow[]; readonly checked: { readonly subject: string; readonly filings: number; readonly reports: number } };

const MAX_FIGURES = 12;
const RADIUS = 70;
const MULTIPLIER: Readonly<Record<string, number>> = { thousand: 1e3, k: 1e3, million: 1e6, mn: 1e6, m: 1e6, billion: 1e9, bn: 1e9, b: 1e9 };
const FIGURE = /\$\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?:\s?(thousand|million|billion|mn|bn|k|m|b)\b)?/gi;

const usd = (cents: number): string => `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const centsOf = (usdAmount: number): number => Math.round(usdAmount * 100);
const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Page text as a person reads it: markdown links, emphasis and escapes removed, whitespace collapsed. */
export const readable = (text: string): string =>
  text.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\\([\\`*_{}[\]()#+\-.!$])/g, "$1").replace(/\*\*|__/g, "").replace(/\s+/g, " ").trim();

/** The words around [start, end), widened to whole words; "…" marks a cut. */
export function excerpt(text: string, start: number, end: number, radius = RADIUS): string {
  let s = Math.max(0, start - radius);
  let e = Math.min(text.length, end + radius);
  while (s > 0 && text[s - 1] !== " ") s--;
  while (e < text.length && text[e] !== " ") e++;
  return `${s > 0 ? "…" : ""}${text.slice(s, e).trim()}${e < text.length ? "…" : ""}`;
}

export type Figure = { readonly cents: number; readonly start: number; readonly end: number; readonly written: string };

/** Every dollar figure as written, its value exact: "$740 million" is 740,000,000, never 740,000. */
export function figuresIn(text: string): Figure[] {
  return [...text.matchAll(FIGURE)].map((m) => {
    const value = Number(`${m[1]!.replace(/,/g, "")}${m[2] ?? ""}`) * (m[3] ? (MULTIPLIER[m[3].toLowerCase()] ?? 1) : 1);
    return { cents: Math.round(value * 100), start: m.index, end: m.index + m[0].length, written: m[0] };
  });
}

type Group = { cents: number; rows: readonly FactRow[] };

const names = (rows: readonly FactRow[], side: "firm" | "client"): string => {
  const set = [...new Set(rows.flatMap((r) => (r[side] ? [r[side]!.name] : [])))];
  return set.length === 1 ? set[0]! : `${set.length} ${side === "firm" ? "firms" : "clients"}`;
};
const span = (rows: readonly FactRow[]): string => {
  const sorted = [...rows].sort((a, b) => (a.periodKey ?? 0) - (b.periodKey ?? 0));
  const [a, b] = [sorted[0]?.period ?? sorted[0]?.date, sorted[sorted.length - 1]?.period ?? sorted[sorted.length - 1]?.date];
  return a === b ? `${a}` : `${a} to ${b}`;
};
const who = (rows: readonly FactRow[]): string => `${names(rows, "firm")} for ${names(rows, "client")}`;

/** Sums of two or more counted reports: by firm, by client, and all of them. The same set of reports is offered once. */
function sums(counted: readonly FactRow[]): Group[] {
  const by = (key: (r: FactRow) => number | undefined) => {
    const m = new Map<number, FactRow[]>();
    for (const r of counted) {
      const k = key(r);
      if (k !== undefined) m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m.values()];
  };
  const seen = new Set<string>();
  return [...by((r) => r.firm?.id), ...by((r) => r.client?.id), [...counted]]
    .filter((g) => g.length > 1)
    .filter((g) => {
      const k = g.map((r) => r.ref).sort().join("|");
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .map((g) => ({ cents: g.reduce((n, r) => n + centsOf(r.amountUsd ?? 0), 0), rows: g }));
}

const LEGAL_SUFFIX = /\b(?:l\.?l\.?c|l\.?l\.?p|inc|corp|corporation|co|company|ltd|pbc|plc|lp|pllc|n\.?a)\.?$/i;
/** The name an article would use: "ANTHROPIC, PBC" → "ANTHROPIC", "DLA PIPER LLP (US)" → "DLA PIPER". */
export function coreName(filed: string): string {
  let n = filed.split(",")[0]!.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  while (LEGAL_SUFFIX.test(n) && n.replace(LEGAL_SUFFIX, "").trim().length >= 3) n = n.replace(LEGAL_SUFFIX, "").trim();
  return n;
}

/** The client and firm names of the reports behind a figure, as an article would write them. */
const namesOf = (rows: readonly FactRow[]): string[] =>
  [...new Set([...rows.flatMap((r) => (r.client ? [coreName(r.client.name)] : [])), ...rows.flatMap((r) => (r.firm ? [coreName(r.firm.name)] : []))])].filter((n) => n.length >= 3);

const SUFFIX_AFTER = /^,?\s*(?:l\.?l\.?c|l\.?l\.?p|inc|corp|corporation|co|company|ltd|pbc|plc|lp|pllc|n\.?a)\b/i;
const SENTENCE_START = /(?:^|[.!?]["'”)]?)\s*["'“(]?$/;

/**
 * Whether the name appears wholly inside the excerpt window around [start, end) (review I1). A one-word name can be an ordinary
 * word ("GAP, INC." and "a funding gap"), so it counts only with its legal suffix, or capitalised; a capital that only opens a
 * sentence does not count when the article also uses the word in lower case. Unsure means not named.
 */
function namedNear(text: string, start: number, end: number, name: string): boolean {
  if (name.length < 3) return false;
  const [lo, hi] = [Math.max(0, start - RADIUS), Math.min(text.length, end + RADIUS)];
  const oneWord = !/\s/.test(name);
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escape(name).replace(/\s+/g, "\\s+")}(?![\\p{L}\\p{N}])`, "giu");
  const hits = [...text.matchAll(re)];
  const usedAsWord = oneWord && hits.some((h) => h[0][0] !== h[0][0]!.toUpperCase());
  return hits.some((h) => {
    if (h.index < lo || h.index + h[0].length > hi) return false;
    if (!oneWord || SUFFIX_AFTER.test(text.slice(h.index + h[0].length))) return true;
    if (h[0][0] === h[0][0]!.toLowerCase()) return false;
    return !(usedAsWord && SENTENCE_START.test(text.slice(Math.max(0, h.index - 4), h.index)));
  });
}

const single = (f: Figure, rows: readonly FactRow[]): string => {
  if (rows.length > 1) return `${rows.length} reports each show ${usd(f.cents)}: ${rows.map((r) => r.period ?? r.date).join(", ")}, ${who(rows)}.`;
  const r = rows[0]!;
  return `${usd(f.cents)}: one report, ${r.period ?? r.date}, ${who([r])} (${r.amountKind}, whole filing, all issues).`;
};
const summed = (f: Figure, rows: readonly FactRow[]): string =>
  `${usd(f.cents)}: a sum computed here of ${rows.length} reports, ${span(rows)}, ${who(rows)}. An amendment replaces the report it corrects, so each amount is counted once.`;

/**
 * A figure MATCHES only when it equals filed amounts and the article names, beside it, who those amounts belong to (review I2).
 * A single report needs its client or firm named; a sum needs every contributing client named, or the firm for its own total.
 */
function figureRow(text: string, f: Figure, counted: readonly FactRow[], groups: readonly Group[]): CheckRow {
  const article = excerpt(text, f.start, f.end);
  const named = (n: string) => namedNear(text, f.start, f.end, n);
  const singles = counted.filter((r) => centsOf(r.amountUsd ?? 0) === f.cents);
  const sums = groups.filter((g) => g.cents === f.cents);
  if (!singles.length && !sums.length) return { kind: "figure", article, state: "not_in_records", refs: [], filings: `No report held here, and no sum of them, shows ${usd(f.cents)}.` };
  const vouched = singles.filter((r) => [r.client, r.firm].some((e) => e && named(coreName(e.name))));
  if (vouched.length) return { kind: "figure", article, state: "matches", refs: vouched.map((r) => r.ref), filings: single(f, vouched) };
  const sum = sums.find(({ rows }) => {
    const firms = new Set(rows.map((r) => r.firm?.id));
    return rows.every((r) => r.client && named(coreName(r.client.name))) || (firms.size === 1 && !!rows[0]!.firm && named(coreName(rows[0]!.firm.name)));
  });
  if (sum) return { kind: "figure", article, state: "matches", refs: sum.rows.map((r) => r.ref), filings: summed(f, sum.rows) };
  const names = namesOf(singles.length ? singles : sums.flatMap((g) => g.rows));
  return {
    kind: "figure",
    article,
    state: "unlinked",
    refs: [],
    filings: `Reports held here show ${usd(f.cents)}, but this part of the article does not name ${names.join(" or ")}, so it is not counted as a match.`,
  };
}

type Person = { name: string; first: string; last: string; positions: Set<string>; refs: RecordRef[] };

function lobbyistsOn(rows: readonly FactRow[], payloadOf: ReadonlyMap<RecordRef, LdaFiling>): Person[] {
  const people = new Map<number, Person>();
  for (const r of rows) {
    for (const a of payloadOf.get(r.ref)?.lobbying_activities ?? []) {
      for (const l of (a as { lobbyists?: { lobbyist?: { id?: number; first_name?: string; last_name?: string }; covered_position?: string | null }[] }).lobbyists ?? []) {
        const { id, first_name: first = "", last_name: last = "" } = l.lobbyist ?? {};
        if (typeof id !== "number" || !first.trim() || !last.trim()) continue;
        const p = people.get(id) ?? { name: `${first.trim()} ${last.trim()}`, first: first.trim(), last: last.trim(), positions: new Set<string>(), refs: [] };
        if (l.covered_position?.trim()) p.positions.add(l.covered_position.trim());
        if (!p.refs.includes(r.ref)) p.refs.push(r.ref);
        people.set(id, p);
      }
    }
  }
  return [...people.values()];
}

/** A lobbyist counts only when the article gives the full name (first, an optional middle initial, last). A surname alone never does. */
function personRows(text: string, people: readonly Person[]): (CheckRow & { at: number })[] {
  return people.flatMap((p) => {
    const out: (CheckRow & { at: number })[] = [];
    const hits = [...text.matchAll(new RegExp(`(?<![\\p{L}])${escape(p.first)}\\s+(?:\\p{L}\\.?\\s+)?${escape(p.last)}(?![\\p{L}])`, "giu"))];
    const hit = hits[0];
    if (hit) {
      const positions = [...p.positions].map((x) => `"${x}"`).join("; ");
      out.push({
        at: hit.index,
        kind: "person",
        article: excerpt(text, hit.index, hit.index + hit[0].length),
        state: "in_filing",
        refs: p.refs,
        filings: `${p.name} is listed as a lobbyist on ${p.refs.length} of these filings${positions ? `; covered position as filed: ${positions}` : ""}.`,
      });
    }
    // A covered position counts only beside this person's full name, inside the same excerpt window (review I1): titles such as
    // "chief of staff to Marco Rubio" or "Legislative Director" fit many people.
    for (const pos of p.positions) {
      const at = pos.length >= 8 ? text.toLowerCase().indexOf(pos.toLowerCase()) : -1;
      const named = at >= 0 && hits.some((h) => h.index >= at - RADIUS && h.index + h[0].length <= at + pos.length + RADIUS);
      if (named) out.push({ at, kind: "position", article: excerpt(text, at, at + pos.length), state: "matches", refs: p.refs, filings: `Covered position for ${p.name} as filed: "${pos}".` });
    }
    return out;
  });
}

export function compareArticle(raw: string, records: readonly SourceRecord[], subject: SubjectKind, subjectName: string): Comparison {
  const text = readable(raw);
  const rows = factRows(records);
  const counted = countedRows(rows, subject);
  const groups = sums(counted);
  const payloadOf = new Map(records.map((r) => [r.ref, r.payload as LdaFiling]));
  const seen = new Set<number>();
  const figures = figuresIn(text).filter((f) => (seen.has(f.cents) ? false : (seen.add(f.cents), true))).slice(0, MAX_FIGURES);
  const all = [...figures.map((f) => ({ ...figureRow(text, f, counted, groups), at: f.start })), ...personRows(text, lobbyistsOn(rows, payloadOf))];
  return {
    rows: all.sort((a, b) => a.at - b.at).map((r): CheckRow => ({ kind: r.kind, article: r.article, filings: r.filings, refs: r.refs, state: r.state })),
    checked: { subject: subjectName, filings: rows.length, reports: counted.length },
  };
}
