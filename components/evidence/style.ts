// Shared class strings and formatters for the evidence components. Text colours: bone, mute or coral only (4.5:1 on panel).
// No box of their own: the side panel supplies the ground; tables use 1px rule lines (mockups 03, 04, 08).
export const BLOCK = "flex flex-col gap-3 text-bone";
export const TABLE = "w-full border-collapse text-left text-[13px]";
export const CELL = "border-b border-rule px-1.5 py-2 align-top";
export const LABEL = "font-mono text-xs uppercase tracking-[0.06em] text-mute";
export const HEAD = `${CELL} ${LABEL} font-bold`;
export const MONO = "font-mono";
export const NOTE = "text-xs text-mute";
/** What a filing says it is ("Q2 2026", "Amendment"): a square 1px rule chip (1px rule inside tables, DESIGN.md), mono, 12px. Words only, never a judgement. */
export const BADGE = "inline-block border border-rule px-1 font-mono text-xs uppercase leading-5 tracking-[0.04em] text-bone";
/** Sub-head: 13px / 600 Space Grotesk in mixed case (mockup 04); the global h3 rule would make it Archivo uppercase. */
export const H3 = "font-sans text-[13px] font-semibold normal-case text-bone";


export const formatUsd = (n: number): string => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** A million or more, short: "$184.2M", "$1.3B" (T30a). Under a million it is written out. The caller keeps the exact figure. */
export function formatUsdShort(n: number): string {
  const a = Math.abs(n);
  if (a < 1_000_000) return formatUsd(n);
  const [d, unit] = a >= 1_000_000_000 ? [1_000_000_000, "B"] : [1_000_000, "M"];
  return `${n < 0 ? "-" : ""}$${(a / d).toFixed(1).replace(/\.0$/, "")}${unit}`;
}

/** "USD" reads as dollars; any other unit is written after the number. */
export const formatMeasure = (n: number, unit: string): string => (unit === "USD" ? formatUsd(n) : `${n.toLocaleString("en-US")} ${unit}`);
