// A figure's citation (Task 30b, item 7), written by code from what the panel shows: the exact figure, what it is and what it
// covers in the forms' own terms, how many records it is counted from, the source and the day, then a link per record.
// Records and dates only: the label and sub-line are the server's figure statements (lib/panel/statements.ts), never the model's.
import type { RecordRef } from "@/lib/domain";
import { formatUsd } from "@/components/evidence/style";
import { dates } from "@/lib/plain/words";

const SOURCE: Readonly<Record<string, string>> = { lda: "Senate LDA", fec: "FEC", congress: "Congress.gov", senate: "Senate.gov" };
/** A dollar figure is always one whole filing's amount, every issue on it (lib/sources/lda.ts amountOf). */
const WHOLE = "whole filing, all issues";

type Common = { refs: readonly RecordRef[]; unit: string; /** YYYY-MM-DD */ accessed: string; urlFor: (ref: string) => string | null };
export type TileCite = Common & { value: string | number; label: string; sub?: string };
export type BarCite = Common & { label: string; value: number; measure: string; note?: string };

const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
const amount = (value: string | number, unit: string): string =>
  unit === "USD" && typeof value === "number" ? formatUsd(value) : typeof value === "number" ? `${value.toLocaleString("en-US")}${unit ? ` ${unit}` : ""}` : `${value}${unit ? ` ${unit}` : ""}`;

function tail(refs: readonly RecordRef[], accessed: string, urlFor: Common["urlFor"]): { line: string; links: string[] } {
  const prefixes = [...new Set(refs.map((r) => r.slice(0, r.indexOf(":"))))];
  const what = prefixes.every((p) => p === "lda") ? "filing" : "record";
  const count = refs.length === 1 ? `from 1 ${what}` : `across ${refs.length.toLocaleString("en-US")} ${what}s`;
  const sources = prefixes.map((p) => SOURCE[p] ?? p).join(" and ");
  return { line: `${count}, ${sources}, accessed ${dates(accessed)}.`, links: refs.map((r) => urlFor(r) ?? r) };
}

const withWhole = (unit: string, text: string): string => (unit === "USD" && !text.includes(WHOLE) ? (text ? `${text}; ${WHOLE}` : WHOLE) : text);

export function tileCitation({ value, unit, label, sub, refs, accessed, urlFor }: TileCite): string {
  const note = withWhole(unit, sub ?? "");
  const t = tail(refs, accessed, urlFor);
  return [dates(`${amount(value, unit)}, ${lower(label)}${note ? ` (${note})` : ""}, ${t.line}`), ...t.links].join("\n");
}

export function barCitation({ label, value, unit, measure, note, refs, accessed, urlFor }: BarCite): string {
  const t = tail(refs, accessed, urlFor);
  return [dates(`${label}: ${amount(value, unit)}, ${withWhole(unit, measure)}${note ? ` (${note})` : ""}, ${t.line}`), ...t.links].join("\n");
}
