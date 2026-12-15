// Shared class strings and formatters for the evidence components. Text colours: bone, mute or coral only (4.5:1 on panel).
export const BLOCK = "flex flex-col gap-3 border-2 border-bone bg-panel p-4 text-bone";
export const TABLE = "w-full border-collapse text-left text-[13px]";
export const CELL = "border-b border-rule px-1.5 py-2 align-top";
export const HEAD = `${CELL} text-xs font-semibold uppercase tracking-wider text-mute`;
export const MONO = "font-mono";
export const NOTE = "text-xs text-mute";
export const H3 = "text-sm uppercase text-bone";

export const formatUsd = (n: number): string => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** "USD" reads as dollars; any other unit is written after the number. */
export const formatMeasure = (n: number, unit: string): string => (unit === "USD" ? formatUsd(n) : `${n.toLocaleString("en-US")} ${unit}`);
