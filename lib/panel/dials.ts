// Task 23 (decision 021): the panel's dials, a date range and a minimum amount. They filter the node's rows in code and the
// figure statements are written again from what is left by the same panelFigures the server ran, so every rule in facts.ts
// (an amendment replaces its report, a repeated amount counts once, "on behalf of" stays out) holds. No model call. Pure: the
// browser runs it on the rows the server sent with the panel (the panel_rows event).
import { panelFigures } from "./statements";
import { repeatExtra, type Facts, type FactRow } from "./facts";

/** null bounds are open. `minAmount` 0 is off; above 0, a filing that gives no amount is left out too. */
export type Dials = { readonly from: string | null; readonly to: string | null; readonly minAmount: number };
export const OPEN_DIALS: Dials = { from: null, to: null, minAmount: 0 };

export const isOpen = (d: Dials): boolean => d.from === null && d.to === null && d.minAmount <= 0;

/** Why rows were left out, each row counted once under the first reason that applies, in this order. */
export type LeftOut = { readonly noDate: number; readonly before: number; readonly after: number; readonly noAmount: number; readonly below: number };

export type DialBounds = { readonly from: string | null; readonly to: string | null; /** Each distinct amount, ascending: the slider's stops. */ readonly amounts: readonly number[] };

export function dialBounds(rows: readonly FactRow[]): DialBounds {
  const dates = rows.flatMap((r) => (r.date ? [r.date] : [])).sort();
  const amounts = [...new Set(rows.flatMap((r) => (r.amountUsd !== null && r.amountUsd > 0 ? [r.amountUsd] : [])))].sort((a, b) => a - b);
  return { from: dates[0] ?? null, to: dates[dates.length - 1] ?? null, amounts };
}

type Reason = keyof LeftOut;
function reasonOut(r: FactRow, d: Dials): Reason | null {
  if ((d.from !== null || d.to !== null) && r.date === null) return "noDate";
  if (d.from !== null && (r.date as string) < d.from) return "before";
  if (d.to !== null && (r.date as string) > d.to) return "after";
  if (d.minAmount > 0 && r.amountUsd === null) return "noAmount";
  if (d.minAmount > 0 && (r.amountUsd as number) < d.minAmount) return "below";
  return null;
}

/**
 * `amended` counts the amendments the dates leave out (review I2): the reports they replaced were dropped before the rows were
 * sent, so a range that leaves out the amendment shows neither, and the screen must say so. An amount filter is not counted:
 * the amendment's amount is the filed one, and the one it corrected never counts.
 */
/**
 * `twinsOut` (review M1): kept filings that repeat the amount of a twin the dials leave out. Over every filing they count once;
 * over what is kept they count as new money, so the screen says so.
 */
export function applyDials(rows: readonly FactRow[], d: Dials): { rows: readonly FactRow[]; out: LeftOut; amended: number; twinsOut: number } {
  const out: Record<Reason, number> = { noDate: 0, before: 0, after: 0, noAmount: 0, below: 0 };
  let amended = 0;
  const kept = rows.filter((r) => {
    const why = reasonOut(r, d);
    if (why) {
      out[why] += 1;
      if (r.replaces > 0 && (why === "noDate" || why === "before" || why === "after")) amended += 1;
    }
    return why === null;
  });
  const all = new Set(repeatExtra(rows));
  const still = new Set(repeatExtra(kept));
  const twinsOut = kept.filter((r) => all.has(r.ref) && !still.has(r.ref)).length;
  return { rows: kept, out, amended, twinsOut };
}

/**
 * The statements that put the dials' figures on screen, appended after the panel's program (a later statement under a name
 * replaces the earlier one; `name = null` draws nothing). Every server-written statement is written again or set to null, and
 * the root never: the model's order stands. Null when the dials are open, so the server's own statements show unchanged.
 */
export function dialOverrides(nodeId: string, rows: readonly FactRow[], cut: Facts["cut"], plain: boolean, d: Dials): string | null {
  if (isOpen(d)) return null;
  const base = panelFigures(nodeId, rows, cut, plain ? { plain: true } : undefined);
  if (!base) return null;
  const kept = applyDials(rows, d).rows;
  // Review I1: a cut panel's figures now cover what the dials kept of the `shown` most recent, and say so.
  // Review M2: Everyone's summary is about the forms shown, and says so.
  const next = kept.length > 0 ? panelFigures(nodeId, kept, cut ? { ...cut, kept: kept.length } : null, plain ? { plain: true, filtered: true } : undefined) : null;
  return [...base.byName.keys()].map((name) => next?.byName.get(name)?.trimEnd() ?? `${name} = null`).join("\n");
}
