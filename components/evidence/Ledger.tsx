"use client";
// Dated money rows. A total counts only counted rows; "on behalf of" rows (typed field, decision 012) sit in their own group.
// A donation filed by both sides is two rows, each labelled by who filed it (data rule 5). Nothing is merged.
import type { LedgerProps, LedgerRowData } from "@/lib/openui/evidence-schema";
import { SourceChip } from "./SourceChip";
import { BADGE, BLOCK, CELL, H3, HEAD, MONO, NOTE, TABLE, formatUsd } from "./style";
import { useWords } from "@/lib/plain/wording-context";

const FILED_BY_WORDS = { committee: "Filed by the committee", campaign: "Filed by the campaign" } as const;

/** Two columns so a row reads in the 440px side panel: the filing (date, badges, who to whom) and the amount with its source. */
function RowsTable({ rows }: { rows: readonly LedgerRowData[] }) {
  const w = useWords();
  return (
    <table className={TABLE}>
      <thead>
        <tr>
          <th scope="col" className={HEAD}>{w("Filing")}</th>
          <th scope="col" className={`${HEAD} text-right`}>Amount</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={`${r.sourceRef}-${r.filedBy ?? ""}-${i}`}>
            <td className={CELL}>
              <span className={MONO}>{r.date}</span>
              {r.badges && r.badges.length > 0 ? (
                <span className="mt-1 flex flex-wrap gap-1">
                  {r.badges.map((b) => <span key={b} className={BADGE}>{w(b)}</span>)}
                </span>
              ) : null}
              <p className="mt-1"><span className={NOTE}>{w("From")}</span> {r.from}</p>
              <p><span className={NOTE}>{w("To")}</span> {r.to}</p>
            </td>
            <td className={`${CELL} text-right`}>
              <span className={MONO}>{formatUsd(r.amountUsd)}</span>
              <span className={`block ${NOTE}`}>{w(r.amountLabel)}</span>
              {r.filedBy ? <span className={`block ${NOTE}`}>{FILED_BY_WORDS[r.filedBy]}</span> : null}
              <span className="mt-1 block"><SourceChip sourceRef={r.sourceRef} label={r.sourceLabel ?? r.sourceRef} tier={r.tier} /></span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const groupRows = (rows: readonly LedgerRowData[], key: "from" | "to"): Map<string, LedgerRowData[]> =>
  rows.reduce((groups, r) => new Map(groups).set(r[key], [...(groups.get(r[key]) ?? []), r]), new Map<string, LedgerRowData[]>());

const SIDES = ["committee", "campaign"] as const;

/** A total of counted rows only; the note says what the amounts are and that subcontracts are out. */
function TotalLine({ testId, heading, rows, note }: { testId: string; heading: string; rows: readonly LedgerRowData[]; note?: string }) {
  const sum = rows.reduce((acc, r) => acc + r.amountUsd, 0);
  const labels = [...new Set(rows.map((r) => r.amountLabel))].join("; ");
  return (
    <p data-testid={testId} className="text-[13px]">
      {heading}: total of {rows.length} counted {rows.length === 1 ? "row" : "rows"}: <span className={`${MONO} font-bold`}>{formatUsd(sum)}</span>
      <span className={`block ${NOTE}`}>{labels}. Subcontracts (&quot;on behalf of&quot;) are not in this total.{note ? ` ${note}` : ""}</span>
    </p>
  );
}

export function Ledger({ rows, groupBy, total }: LedgerProps) {
  if (rows.length === 0) return <div className={BLOCK}><p className="text-[13px] font-semibold">No records found</p></div>;
  const counted = rows.filter((r) => r.onBehalfOf !== true);
  const subcontracts = rows.filter((r) => r.onBehalfOf === true);
  // A gift filed by both sides is two records of one gift: never add across sides (data rule 5).
  const plain = counted.filter((r) => r.filedBy === undefined);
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
      {total && plain.length > 0 ? <TotalLine testId="ledger-total" heading="Total" rows={plain} /> : null}
      {total
        ? SIDES.map((side) => {
            const sideRows = counted.filter((r) => r.filedBy === side);
            return sideRows.length > 0 ? <TotalLine key={side} testId={`ledger-total-${side}`} heading={FILED_BY_WORDS[side]} rows={sideRows} note="The committee's and the campaign's rows are not added together." /> : null;
          })
        : null}
      {subcontracts.length > 0 ? (
        <section aria-labelledby="ledger-subcontracts" className="flex flex-col gap-2 border-t border-rule pt-3">
          <h3 id="ledger-subcontracts" className={H3}>subcontracts, not counted</h3>
          <p className={NOTE}>These filings read &quot;on behalf of&quot;. The same money may already be counted in another filing.</p>
          <RowsTable rows={subcontracts} />
        </section>
      ) : null}
    </div>
  );
}
