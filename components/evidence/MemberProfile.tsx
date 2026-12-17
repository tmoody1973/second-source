"use client";
// The member card (mockup 04's layout): a sponsor or co-sponsor of the bill, opened from the bill card. Name, party, state and
// what they did on the bill come from the bill's Congress.gov record; chamber, committees, website and accounts from the
// congress-legislators snapshot for the same bioguide id (lib/member/card.ts). Records and dates only: a committee the bill
// was referred to says so, with the day, and nothing more. What is missing is said, never filled in.
import { billDate, partyState } from "@/lib/bill/words";
import type { CommitteeSeat, MemberProfileProps } from "@/lib/openui/member-schema";
import { usePlain } from "@/lib/plain/wording-context";
import { MemberSaid } from "@/components/web/MemberSaid";
import { Photo } from "./bill/People";
import { openableUrl } from "./SourceChip";
import { BADGE, H3, LABEL, NOTE } from "./style";

const SERVICE_LABEL: Readonly<Record<string, string>> = { x: "X", bluesky: "Bluesky", facebook: "Facebook", instagram: "Instagram", youtube: "YouTube", mastodon: "Mastodon" };
const LINK = "inline-flex min-h-11 items-center gap-1 text-[13px] text-coral underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";

function Role({ m }: { m: MemberProfileProps }) {
  const plain = usePlain();
  const { role, bill } = m;
  const when = (d: string) => billDate(d, true);
  const line =
    role.kind === "sponsor"
      ? plain
        ? `Introduced ${bill.label}${role.date ? ` on ${when(role.date)}` : ""}.`
        : `Sponsor of ${bill.label}${role.date ? ` · Introduced ${role.date}` : ""}`
      : plain
        ? `Signed on to ${bill.label} as a co-sponsor${role.date ? ` on ${when(role.date)}` : ""}.`
        : `Cosponsor of ${bill.label}${role.date ? ` · Signed ${role.date}` : " · No date on record"}`;
  return (
    <section aria-label="In this search" className="flex flex-col gap-1.5 border-t border-rule pt-4">
      <p className={LABEL}>In this search</p>
      <p className="m-0 text-[14px] font-semibold">{line}</p>
      {role.original || role.withdrawn ? (
        <p className="m-0 flex flex-wrap gap-2">
          {role.original ? <span className={BADGE}>{plain ? "From the start" : "Original"}</span> : null}
          {role.withdrawn ? <span className={`${BADGE} border-coral`}>{plain ? `Withdrew ${when(role.withdrawn)}` : `Withdrew ${role.withdrawn}`}</span> : null}
        </p>
      ) : null}
      <p className={NOTE}>{plain ? `From the Congress.gov record of ${bill.label}.` : `Congress.gov, ${bill.label} record.`}</p>
    </section>
  );
}

function Referred({ seat, label }: { seat: CommitteeSeat; label: string }) {
  const plain = usePlain();
  if (!seat.referred) return null;
  return <p className="m-0 text-[13px] text-bone">{plain ? `${label} was sent to this committee on ${billDate(seat.referred, true)}.` : `${label} was referred to this committee on ${seat.referred}.`}</p>;
}

function Committees({ m }: { m: MemberProfileProps & { roster: NonNullable<MemberProfileProps["roster"]> } }) {
  const list = m.roster.committees;
  return (
    <section aria-labelledby={`mc-committees-${m.bioguideId}`} className="flex flex-col gap-2 border-t border-rule pt-4">
      <h4 id={`mc-committees-${m.bioguideId}`} className={H3}>Committees</h4>
      {list.length === 0 ? (
        <p className="text-[13px]">No committee seats in the snapshot.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {list.map((c) => (
            <li key={c.code} className={`flex flex-col gap-1 border-2 px-3 py-2 ${c.referred || c.subcommittees.some((s) => s.referred) ? "border-coral" : "border-bone"}`}>
              <p className="m-0 flex flex-wrap items-baseline gap-x-2 text-[13px] font-semibold uppercase tracking-[0.04em]">
                <span>{c.name}</span>
                {c.title ? <span className={BADGE}>{c.title}</span> : null}
              </p>
              <Referred seat={c} label={m.bill.label} />
              {c.subcommittees.length > 0 ? (
                <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-[13px] text-mute">
                  {c.subcommittees.map((s) => (
                    <li key={s.code}>
                      {s.name}
                      {s.title ? ` · ${s.title}` : ""}
                      <Referred seat={s} label={m.bill.label} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const hostOf = (u: string): string => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

function Links({ roster }: { roster: NonNullable<MemberProfileProps["roster"]> }) {
  // Only http(s) urls are opened (security review minor): the snapshot's values are not trusted to be links.
  const website = openableUrl(roster.website);
  const accounts = roster.accounts.flatMap((a) => { const url = openableUrl(a.url); return url ? [{ ...a, url }] : []; });
  const none = !website && accounts.length === 0;
  return (
    <section aria-label="Official website and accounts" className="flex flex-col gap-1 border-t border-rule pt-4">
      <h4 className={H3}>Official website and accounts</h4>
      {none ? <p className="text-[13px]">No official website or accounts in the snapshot.</p> : null}
      <ul className="m-0 flex list-none flex-wrap gap-x-4 p-0">
        {website ? (
          <li>
            <a href={website} target="_blank" rel="noopener noreferrer" className={LINK}>
              {hostOf(website)}
              <span className="sr-only">, official website (opens in a new tab)</span>
              <span aria-hidden="true">↗</span>
            </a>
          </li>
        ) : null}
        {accounts.map((a) => (
          <li key={a.service}>
            <a href={a.url} target="_blank" rel="noopener noreferrer" className={LINK}>
              {`${SERVICE_LABEL[a.service] ?? a.service} ${a.service === "x" ? "@" : ""}${a.handle}`}
              <span className="sr-only"> (opens in a new tab)</span>
              <span aria-hidden="true">↗</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MemberProfile(m: MemberProfileProps) {
  const plain = usePlain();
  const now = m.chamberNow ? (plain ? `now in the ${m.chamberNow}` : `now ${m.chamberNow}`) : null;
  const where = [partyState(m, plain), m.chamber, now].filter(Boolean).join(" · ");
  return (
    <section aria-label={`Member card: ${m.name}`} className="flex flex-col gap-4 border-2 border-bone bg-panel p-4 text-bone">
      <header className="flex gap-4">
        <Photo m={m} />
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className={`${LABEL} font-bold`}>Member of Congress</p>
          <h3 tabIndex={-1} className="m-0 text-[22px] leading-[1.1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">{m.name}</h3>
          <p className="m-0 text-sm text-mute">{where}</p>
        </div>
      </header>
      <Role m={m} />
      {m.roster ? (
        <>
          <Committees m={{ ...m, roster: m.roster }} />
          <Links roster={m.roster} />
          <p className={NOTE}>
            {plain
              ? `Committees, website and accounts are from the public congress-legislators list, as of ${billDate(m.roster.asOf, true)}, matched by the member's official id (${m.bioguideId}).`
              : `Committees, website and accounts: congress-legislators (public domain), snapshot of ${m.roster.asOf}, joined on bioguide id ${m.bioguideId}.`}
          </p>
        </>
      ) : (
        <p role="status" className="border-t border-rule pt-4 text-[13px]">
          {`congress-legislators' list of current members has no entry for bioguide id ${m.bioguideId}, so committees, website and accounts are not shown. A former member is not on that list.`}
        </p>
      )}
      <MemberSaid m={m} />
    </section>
  );
}
