"use client";
// The lobbying forms in this panel that name the bill, counted in code by the quarter each covers (lib/bill/card.ts). Each
// count is written out; the column is only its picture. Dates and counts only: nothing here says what came of the lobbying.
import type { BillTimelineProps } from "@/lib/openui/bill-schema";
import { usePlain } from "@/lib/plain/wording-context";
import { LABEL, NOTE } from "../style";

const MONTHS: Readonly<Record<string, string>> = { "1": "Jan–Mar", "2": "Apr–Jun", "3": "Jul–Sep", "4": "Oct–Dec" };
const split = (label: string, plain: boolean): [string, string] => {
  const m = /^Q([1-4]) (\d{4})$/.exec(label);
  if (!m) return [label, ""];
  return [plain ? (MONTHS[m[1] as string] as string) : `Q${m[1]}`, m[2] as string];
};
const forms = (n: number): string => `${n} form${n === 1 ? "" : "s"}`;

export function Quarters({ lobbying, bill }: { lobbying: NonNullable<BillTimelineProps["lobbying"]>; bill: string }) {
  const plain = usePlain();
  const max = Math.max(1, ...lobbying.quarters.map((q) => q.count));
  const coverage =
    lobbying.total !== undefined
      ? plain
        ? `Counted from the ${lobbying.counted} most recent of ${lobbying.total} forms on record; older forms are not in these bars.`
        : `Counted from the ${lobbying.counted} most recent of ${lobbying.total} filings on record; earlier filings are not counted.`
      : plain
        ? `Counted from all ${forms(lobbying.counted)} in this panel.`
        : `Counted from all ${lobbying.counted} filings in this panel.`;
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className={LABEL}>{plain ? `Lobbying forms that name ${bill}, by three months covered` : `Lobbying filings listing ${bill}, per quarter`}</figcaption>
      {lobbying.quarters.length > 0 ? (
        <ul aria-label="Lobbying forms per quarter" className="flex items-end gap-1.5 overflow-x-auto pb-1">
          {lobbying.quarters.map((q) => {
            const [top, year] = split(q.label, plain);
            return (
              <li key={q.label} className="flex min-w-11 flex-1 flex-col items-center gap-1">
                <span className="sr-only">{`${q.label}: ${forms(q.count)}`}</span>
                <span aria-hidden="true" className="font-mono text-[13px] text-bone">{q.count}</span>
                <span aria-hidden="true" className="flex h-20 w-full items-end bg-rule/40">
                  <span className="block w-full bg-bone" style={{ height: `${(q.count / max) * 100}%` }} />
                </span>
                <span aria-hidden="true" className="flex flex-col items-center font-mono text-[12px] leading-tight text-mute">
                  <span className="text-bone">{top}</span>
                  <span>{year}</span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-[13px]">{plain ? "None of these forms names a quarter." : "No filing here names a quarter."}</p>
      )}
      <p className={NOTE}>{coverage}</p>
      {lobbying.noQuarter > 0 ? (
        <p className={NOTE}>{`${forms(lobbying.noQuarter)} ${lobbying.noQuarter === 1 ? "names no quarter and is" : "name no quarter and are"} not in the bars.`}</p>
      ) : null}
      <p className={NOTE}>{plain ? "Counts and dates only. A form that names the bill says the firm lobbied on it." : "Counts and dates only; each filing lists the bill as an issue lobbied on."}</p>
    </figure>
  );
}
