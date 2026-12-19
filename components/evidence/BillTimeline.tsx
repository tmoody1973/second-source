"use client";
// The bill card, at the top of every bill's panel: what the bill is (Congress's own CRS summary), who introduced it and who
// signed on, where it is in the process, and every lobbying form on record that names it, per quarter. Every value is the
// server's, written from the Congress.gov record and lda.gov's filings (lib/bill/card.ts); the model never writes this
// component. When Congress.gov does not answer, the card says so and the rest of the panel keeps working.
import { useMemo } from "react";
import { useOpenPage } from "@/components/workspace/panel-page";
import { billDate, ordinal } from "@/lib/bill/words";
import { easternDay } from "@/lib/eastern-day";
import type { BillTimelineProps } from "@/lib/openui/bill-schema";
import { memberProfile, type MemberProfileProps } from "@/lib/openui/member-schema";
import { usePlain } from "@/lib/plain/wording-context";
import { Cosponsors, Sponsor, type OpenMember } from "./bill/People";
import { MemberProfile } from "./MemberProfile";
import { Quarters } from "./bill/Quarters";
import { Track } from "./bill/Track";
import { LABEL, NOTE } from "./style";

function Summary({ p }: { p: BillTimelineProps }) {
  const plain = usePlain();
  if (p.summary) {
    const when = billDate(p.summary.date, plain);
    return (
      <div className="flex flex-col gap-1.5">
        <p className={LABEL}>{plain ? "What the bill does" : "CRS summary"}</p>
        <p className="text-[15px] leading-relaxed text-bone">{p.summary.text}</p>
        <p className={NOTE}>
          {`From the Congressional Research Service summary of the version “${p.summary.version}”, ${when}.`}
          {p.summary.cut ? (plain ? " First sentences only; the full summary is on Congress.gov." : " Opening sentences; full text on Congress.gov.") : ""}
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <p className={LABEL}>{plain ? "What the bill does" : "CRS summary"}</p>
      <p className="text-[14px] text-bone">{p.noSummary === "not_read" ? "The summary was not read this time; it is on Congress.gov." : "Congress hasn't published a summary yet."}</p>
      {p.noSummary !== "not_read" ? <p className={NOTE}>{plain ? "The Congressional Research Service writes one for most bills, often weeks after they are introduced." : "No CRS summary on Congress.gov for any version yet."}</p> : null}
    </div>
  );
}

/** The server's MemberProfile elements (or plain props), each parsed against the schema; one that does not fit is left out. */
function readMembers(xs: BillTimelineProps["members"]): ReadonlyMap<string, MemberProfileProps> {
  const out = new Map<string, MemberProfileProps>();
  for (const x of xs ?? []) {
    const el = x as { type?: unknown; typeName?: unknown; props?: unknown };
    const raw = el?.type === "element" ? (el.typeName === "MemberProfile" ? el.props : null) : x;
    const parsed = memberProfile.safeParse(raw);
    if (parsed.success) out.set(parsed.data.bioguideId, parsed.data);
  }
  return out;
}

/** Opens a sponsor's or co-sponsor's card in the panel; undefined outside a Panel or when the card carries no member cards. */
function useOpenMember(members: BillTimelineProps["members"]): OpenMember {
  const openPage = useOpenPage();
  const byId = useMemo(() => readMembers(members), [members]);
  if (!openPage || byId.size === 0) return undefined;
  return (id, from) => {
    const m = byId.get(id);
    if (m) openPage({ view: <MemberProfile {...m} />, back: "Back to the bill", returnTo: from });
  };
}

export function BillTimeline(p: BillTimelineProps) {
  const plain = usePlain();
  const open = useOpenMember(p.members);
  const { bill } = p;
  const chamber = p.track?.origin;
  const intro = p.track?.steps.find((s) => s.key === "introduced")?.date;
  return (
    <section aria-label={`Bill card: ${bill.label}${bill.title ? `, ${bill.title}` : ""}`} className="@container flex flex-col gap-5 border-2 border-bone bg-panel p-4 text-bone">
      <header className="flex flex-col gap-1.5">
        <p className={`${LABEL} flex flex-wrap gap-x-2`}>
          <span>Bill</span><span aria-hidden="true">·</span><span>{`${ordinal(bill.congress)} Congress`}</span>
          {chamber ? <><span aria-hidden="true">·</span><span>{plain ? `Started in the ${chamber}` : `${chamber} origin`}</span></> : null}
        </p>
        <p className="font-mono text-[15px] font-bold text-coral">{bill.label}</p>
        <h3 className="m-0 text-[22px] leading-[1.1]">{bill.title ?? bill.label}</h3>
      </header>
      {p.status === "could_not_check" ? (
        <p role="status" className="border-2 border-coral p-3 text-[14px]">
          Congress.gov did not answer, so this bill&apos;s summary, sponsors and stage are not shown. The rest of the panel still works.
        </p>
      ) : null}
      {p.status === "none" ? <p role="status" className="text-[14px]">No records found on Congress.gov for this bill number.</p> : null}
      {p.status === "ok" ? <Summary p={p} /> : null}
      {p.sponsor || p.cosponsors ? (
        <div className="grid gap-4 border-t border-rule pt-4 @2xl:grid-cols-2">
          {p.sponsor ? <Sponsor m={p.sponsor} introduced={intro} open={open} /> : null}
          {p.cosponsors ? <Cosponsors list={p.cosponsors} open={open} /> : null}
        </div>
      ) : null}
      {p.track ? <div className="border-t border-rule pt-4"><Track track={p.track} /></div> : null}
      {p.lobbying ? <div className="border-t border-rule pt-4"><Quarters lobbying={p.lobbying} bill={bill.label} congress={bill.congress} /></div> : null}
      <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-rule pt-4">
        <a
          href={bill.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center font-mono text-[13px] uppercase tracking-wider text-coral underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
        >
          {`View ${bill.label} on Congress.gov`}<span aria-hidden="true">&nbsp;↗</span><span className="sr-only"> (opens in a new tab)</span>
        </a>
        {bill.fetchedAt ? <p className={NOTE}>{plain ? `Read from Congress.gov on ${billDate(easternDay(bill.fetchedAt), true)}` : `Congress.gov, read ${easternDay(bill.fetchedAt)}`}</p> : null}
      </footer>
    </section>
  );
}
