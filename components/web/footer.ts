// The footer words for a web call: which tool ran, whether Monid served it, the time, and only a cost the service returned.
import { savedOn } from "@/lib/share/saved-on";
import type { Ran } from "@/lib/web/search";

const CLOCK = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", hourCycle: "h12" });
/**
 * When a saved search or reading ran, with its day, in Eastern time like a shared link's "Saved" label: a saved reply is never
 * shown with a bare time, which reads as today. Built from parts, so it is the same text on the server and in every browser.
 */
export function capturedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const part = (t: string) => CLOCK.formatToParts(d).find((p) => p.type === t)?.value ?? "";
  return `${savedOn(iso)} at ${part("hour")}:${part("minute")} ${part("dayPeriod").toUpperCase() === "AM" ? "a.m." : "p.m."} Eastern`;
}

/** The small label under each web result: its date, that it is a web result, and "via Monid" when Monid served it. */
export const webLabel = (date: string, viaMonid: boolean): string => `${date} · Web result${viaMonid ? " · via Monid" : ""}`;

export const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
export const dollars = (n: number): string => `$${n.toLocaleString("en-US", { maximumFractionDigits: 4 })}`;
const via = (r: Ran) => `${r.tool}${r.viaMonid ? " via Monid" : ""}`;

/** The cost as returned: a total when every tool returned one, the known part plus who did not when some did, else nothing. */
function cost(ran: readonly Ran[]): string | null {
  const known = ran.flatMap((r) => (r.costUsd === null ? [] : [r.costUsd]));
  if (known.length === 0) return null;
  const sum = dollars(known.reduce((a, b) => a + b, 0));
  const missing = [...new Set(ran.filter((r) => r.costUsd === null).map((r) => r.tool))];
  return missing.length === 0 ? sum : `${sum} plus ${missing.join(" and ")}, cost not returned`;
}

export function searchFooter(r: Ran): string {
  const c = cost([r]);
  return [`Searched with ${via(r)}`, seconds(r.ms), ...(c === null ? [] : [c])].join(" · ");
}

export function readFooter(ran: readonly Ran[], ms: number, compared: boolean): string {
  const tools = ran.map((r, i) => (ran.length > 1 && (!r.ok || i < ran.length - 1) ? `${via(r)} (${r.ok ? "read it" : "could not read it"})` : via(r))).join(", then ");
  const c = cost(ran);
  return [`Read with ${tools}`, seconds(ms), ...(c === null ? [] : [c]), ...(compared ? ["compared in code, no model"] : [])].join(" · ");
}
