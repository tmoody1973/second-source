"use client";
// Dated money rows. A total counts only counted rows; "on behalf of" rows (typed field, decision 012) sit in their own group.
// A donation filed by both sides is two rows, each labelled by who filed it (data rule 5). Nothing is merged.
import type { LedgerProps, LedgerRowData } from "@/lib/openui/evidence-schema";
import { SourceChip } from "./SourceChip";
import { BLOCK, CELL, H3, HEAD, MONO, NOTE, TABLE, formatUsd } from "./style";

const FILED_BY_WORDS = { committee: "Filed by the committee", campaign: "Filed by the campaign" } as const;

function RowsTable({ rows }: { rows: readonly LedgerRowData[] }) {
  return (
    <table className={TABLE}>
      <thead>
        <tr>
          <th scope="col" className={HEAD}>Date</th>
          <th scope="col" className={HEAD}>From</th>
          <th scope="col" className={HEAD}>To</th>
          <th scope="col" className={HEAD}>Amount</th>
          <th scope="col" className={HEAD}>Source</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={`${r.sourceRef}-${r.filedBy ?? ""}-${i}`}>
            <td className={CELL}>{r.date}</td>
            <td className={CELL}>{r.from}</td>
            <td className={CELL}>{r.to}</td>
            <td className={CELL}>
              <span className={MONO}>{formatUsd(r.amountUsd)}</span>
              <span className={`block ${NOTE}`}>{r.amountLabel}</span>
              {r.filedBy ? <span className={`block ${NOTE}`}>{FILED_BY_WORDS[r.filedBy]}</span> : null}
            </td>
            <td className={CELL}><SourceChip sourceRef={r.sourceRef} label={r.sourceRef} tier={r.tier} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const groupRows = (rows: readonly LedgerRowData[], key: "from" | "to"): Map<string, LedgerRowData[]> =>
  rows.reduce((groups, r) => new Map(groups).set(r[key], [...(groups.get(r[key]) ?? []), r]), new Map<string, LedgerRowData[]>());

export function Ledger({ rows, groupBy, total }: LedgerProps) {
  if (rows.length === 0) return <div className={BLOCK}><p className="text-[13px] font-semibold">No records found</p></div>;
  const counted = rows.filter((r) => r.onBehalfOf !== true);
  const subcontracts = rows.filter((r) => r.onBehalfOf === true);
  const sum = counted.reduce((acc, r) => acc + r.amountUsd, 0);
  const labels = [...new Set(counted.map((r) => r.amountLabel))].join("; ");
  return (
    <div className={BLOCK}>
      {counted.length === 0 ? <p className="text-[13px]">No counted rows.</p> : null}
      {counted.length > 0 && groupBy
        ? [...groupRows(counted, groupBy)].map(([name, group]) => (
            <section key={name} aria-label={name} className="flex flex-col gap-2">
              <h3 className={H3}>{name}</h3>
              <RowsTable rows={group} />
            </section>
          ))
        : counted.length > 0 ? <RowsTable rows={counted} /> : null}
      {total && counted.length > 0 ? (
        <p data-testid="ledger-total" className="text-[13px]">
          Total of {counted.length} counted {counted.length === 1 ? "row" : "rows"}: <span className={`${MONO} font-bold`}>{formatUsd(sum)}</span>
          <span className={`block ${NOTE}`}>{labels}. Subcontracts (&quot;on behalf of&quot;) are not in this total.</span>
        </p>
      ) : null}
      {subcontracts.length > 0 ? (
        <section aria-labelledby="ledger-subcontracts" className="flex flex-col gap-2 border-t-2 border-rule pt-3">
          <h3 id="ledger-subcontracts" className={H3}>subcontracts, not counted</h3>
          <p className={NOTE}>These filings read &quot;on behalf of&quot;. The same money may already be counted in another filing.</p>
          <RowsTable rows={subcontracts} />
        </section>
      ) : null}
    </div>
  );
}
