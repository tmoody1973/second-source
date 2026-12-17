"use client";
// A member of Congress. No FEC candidate ID means "appointed; no campaign records", never $0 (data rule 6).
import type { MemberCardProps } from "@/lib/openui/evidence-schema";
import { Ledger } from "./Ledger";
import { SourceChip } from "./SourceChip";
import { BLOCK, CELL, H3, HEAD, LABEL, NOTE, TABLE } from "./style";

/** The congress-legislators portraits (the bill card's photos come from the same host). A url anywhere else, which a model can
 * write, is never loaded: an image from an outside host can track who views the panel (security review minor). */
const PORTRAIT_PREFIX = "https://unitedstates.github.io/images/congress/";
const portraitSrc = (url: string | undefined): string | null => {
  try {
    return url && new URL(url).href.startsWith(PORTRAIT_PREFIX) ? url : null;
  } catch {
    return null;
  }
};

function Portrait({ name, url: written }: { name: string; url: string | undefined }) {
  const slot = "h-[120px] w-24 flex-none";
  const url = portraitSrc(written);
  // eslint-disable-next-line @next/next/no-img-element -- the portrait is a remote Congress.gov image, not an asset we host
  if (url) return <img src={url} alt={`Official portrait of ${name}`} className={`${slot} object-cover`} />;
  return <div role="img" aria-label={`No portrait on record for ${name}`} className={`${slot} flex items-center justify-center bg-rule p-1 text-center text-xs text-bone`}>No portrait</div>;
}

export function MemberCard({ member, committees, bills, received, moneyStatus }: MemberCardProps) {
  return (
    <div className={BLOCK}>
      <div className="flex gap-4">
        <Portrait name={member.name} url={member.portraitUrl} />
        <div className="flex flex-col gap-1.5">
          <p className={`${LABEL} font-bold`}>Member of Congress</p>
          <h3 className="font-sans text-2xl font-semibold normal-case">{member.name}</h3>
          <p className="text-sm text-mute">{member.party} · {member.state} · {member.chamber}</p>
          <p className="text-sm text-mute">In office since {member.since}</p>
        </div>
      </div>
      <section aria-labelledby="member-committees" className="flex flex-col gap-1">
        <h3 id="member-committees" className={H3}>Committees</h3>
        {committees.length > 0 ? <ul className="flex flex-wrap gap-2 text-[13px]">{committees.map((c) => <li key={c} className="border border-rule px-3 py-1.5">{c}</li>)}</ul> : <p className="text-[13px]">No records found</p>}
      </section>
      <section aria-labelledby="member-bills" className="flex flex-col gap-1">
        <h3 id="member-bills" className={H3}>Bills on this map</h3>
        {bills.length > 0 ? (
          <table className={TABLE}>
            <thead><tr><th scope="col" className={HEAD}>Bill</th><th scope="col" className={HEAD}>Role</th><th scope="col" className={HEAD}>Status</th><th scope="col" className={HEAD}>Source</th></tr></thead>
            <tbody>
              {bills.map((b, i) => (
                <tr key={`${b.bill}-${i}`}>
                  <td className={CELL}>{b.bill}</td><td className={CELL}>{b.role}</td><td className={CELL}>{b.status}</td>
                  <td className={CELL}><SourceChip sourceRef={b.sourceRef} label={b.sourceLabel ?? b.sourceRef} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="text-[13px]">No records found</p>}
      </section>
      <section aria-labelledby="member-money" className="flex flex-col gap-1">
        <h3 id="member-money" className={H3}>Money received</h3>
        {moneyStatus === "appointed_no_campaign_records" ? <p className="text-[13px]">appointed; no campaign records</p> : <Ledger rows={received} />}
      </section>
      <p className={NOTE}>A donation and a vote shown together are two records, not a cause.</p>
    </div>
  );
}
