// Small word helpers the learn screens share, browser-safe (no saved records).
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2025-04-09" -> "April 9, 2025" */
export const dateWords = (iso: string): string => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${d}, ${y}`;
};

/** "a, b and c" */
export const listWords = (xs: readonly string[]): string => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** A count a person would say: exact to 10, then to the nearest 5, 10, 50 or 100. Within a fifth of the count from 1 up. */
export function roughly(n: number): number {
  const step = n <= 10 ? 1 : n <= 100 ? 5 : n <= 500 ? 10 : n <= 2000 ? 50 : 100;
  return Math.max(1, Math.round(n / step) * step);
}

/**
 * The GUESS screen's three answers, low to high, built from the real count `n`: the right one is about n and the other two are
 * about a quarter and four times as far off, so only one reads "Close". Where the right one sits turns with n (n mod 3), so it is
 * not always the middle button; a place with no room below (small n) moves the right one left.
 */
export function guessesFor(n: number): { label: string; value: number }[] {
  const near = roughly(n);
  const ladders = [
    [near, roughly(n * 4), roughly(n * 16)],
    [roughly(n / 4), near, roughly(n * 4)],
    [roughly(n / 16), roughly(n / 4), near],
  ];
  const usable = (xs: number[]) => xs.every((x, i) => x >= 1 && (i === 0 || x > (xs[i - 1] as number))) && xs.filter((x) => Math.abs(x - n) <= n * 0.2).length === 1;
  const start = n % 3;
  const pick = [start, start - 1, 0].map((i) => ladders[Math.max(0, i)] as number[]).find(usable) ?? (ladders[0] as number[]);
  return pick.map((v) => ({ label: `About ${v.toLocaleString("en-US")}`, value: v }));
}
