// The footer words for a web call: which tool ran, whether Monid served it, the time, and only a cost the service returned.
import type { Ran } from "@/lib/web/search";

export const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
export const dollars = (n: number): string => `$${n.toLocaleString("en-US", { maximumFractionDigits: 4 })}`;
const via = (r: Ran) => `${r.tool}${r.viaMonid ? " via Monid" : ""}`;

/** Known costs added up; null when no tool returned one, so no price is shown. */
function cost(ran: readonly Ran[]): number | null {
  const known = ran.flatMap((r) => (r.costUsd === null ? [] : [r.costUsd]));
  return known.length === 0 ? null : known.reduce((a, b) => a + b, 0);
}

export function searchFooter(r: Ran): string {
  const c = cost([r]);
  return [`Searched with ${via(r)}`, seconds(r.ms), ...(c === null ? [] : [dollars(c)])].join(" · ");
}

export function readFooter(ran: readonly Ran[], ms: number, compared: boolean): string {
  const tools = ran.map((r, i) => (ran.length > 1 && (!r.ok || i < ran.length - 1) ? `${via(r)} (${r.ok ? "read it" : "could not read it"})` : via(r))).join(", then ");
  const c = cost(ran);
  return [`Read with ${tools}`, seconds(ms), ...(c === null ? [] : [dollars(c)]), ...(compared ? ["compared in code, no model"] : [])].join(" · ");
}
