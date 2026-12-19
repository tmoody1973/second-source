"use client";
// For reporters: who to ask for comment, and about what. Every line is a record (rule 8); a contact with no
// record-backed fact is not shown, and a phone number is shown only with the record that carries it.
import { SourceChip } from "@/components/evidence/SourceChip";
import { HEAD, TABLE, CELL, NOTE } from "@/components/evidence/style";
import type { CallSheetProps } from "@/lib/openui/call-sheet-schema";

export function CallSheet({ contacts }: CallSheetProps) {
  const shown = contacts.filter((c) => c.facts.length > 0);
  if (shown.length === 0) return <p className="m-0 text-[13px] text-bone">No records found to build a call sheet from.</p>;
  return (
    <table className={`${TABLE} text-bone`}>
      <caption className="sr-only">Call sheet: who to ask, and what the filings say</caption>
      <thead>
        <tr>
          <th scope="col" className={HEAD}>Who</th>
          <th scope="col" className={HEAD}>What the filings show</th>
        </tr>
      </thead>
      <tbody>
        {shown.map((c) => (
          <tr key={c.name}>
            <th scope="row" className={`${CELL} font-semibold`}>
              <span className="block">{c.name}</span>
              <span className={`${NOTE} font-normal`}>{c.role}</span>
              {c.phone && c.phoneSourceRef ? (
                <span className="mt-1 flex flex-col gap-0.5 font-normal">
                  <span className="font-mono text-[13px]">{c.phone}</span>
                  <SourceChip sourceRef={c.phoneSourceRef} label={c.phoneSourceRef} />
                </span>
              ) : null}
            </th>
            <td className={CELL}>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {c.facts.map((f) => (
                  <li key={`${f.sourceRef}-${f.text}`} data-fact="" className="flex flex-col gap-0.5">
                    <span>{f.text}</span>
                    <SourceChip sourceRef={f.sourceRef} label={f.sourceRef} />
                  </li>
                ))}
              </ul>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
