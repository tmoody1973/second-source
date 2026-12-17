"use client";
// The bill card's people: who introduced the bill, with a photo looked up by bioguide id, and who signed on, with the day
// each did. The photos are the public-domain official portraits mirrored by github.com/unitedstates/images; one that does
// not load leaves a "No photo" box, never a broken image.
import { useId, useState } from "react";
import { billDate, partyState, partyWord } from "@/lib/bill/words";
import type { BillCosponsorProps, BillMemberProps } from "@/lib/openui/bill-schema";
import { usePlain } from "@/lib/plain/wording-context";
import { BADGE, LABEL, NOTE } from "../style";

const PHOTO = (id: string) => `https://unitedstates.github.io/images/congress/225x275/${id}.jpg`;
const PARTY_ORDER = ["D", "ID", "I", "L", "R"];

export function Photo({ m }: { m: Pick<BillMemberProps, "name" | "bioguideId"> }) {
  const [failed, setFailed] = useState(false);
  const box = "h-[92px] w-[75px] flex-none border-2 border-bone";
  if (failed) return <div className={`${box} flex items-center justify-center bg-rule p-1 text-center text-xs text-bone`}>No photo</div>;
  // eslint-disable-next-line @next/next/no-img-element -- a remote public-domain portrait, not an asset we host
  return <img src={PHOTO(m.bioguideId)} alt={`Photo of ${m.name}`} width={75} height={92} loading="lazy" onError={() => setFailed(true)} className={`${box} object-cover grayscale`} />;
}

/** Opens a member's card in the panel (components/workspace/panel-page.tsx); absent where there is no card to open. */
export type OpenMember = ((bioguideId: string, from: HTMLElement) => void) | undefined;

const NAME_BUTTON =
  "text-left underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";

/** The member's name: a button that opens their card when there is one, else plain text. */
function Name({ m, open, className }: { m: BillMemberProps; open: OpenMember; className: string }) {
  if (!open) return <span className={className}>{m.name}</span>;
  return (
    <button type="button" aria-label={`${m.name}, open the member card`} onClick={(e) => open(m.bioguideId, e.currentTarget)} className={`${className} ${NAME_BUTTON} min-h-11`}>
      {m.name}
    </button>
  );
}

export function Sponsor({ m, introduced, open }: { m: BillMemberProps; introduced?: string; open?: OpenMember }) {
  const plain = usePlain();
  return (
    <div className="flex gap-3">
      <Photo m={m} />
      <div className="flex min-w-0 flex-col gap-1">
        <p className={LABEL}>Introduced by</p>
        <Name m={m} open={open} className="font-sans text-[17px] leading-tight font-semibold" />
        <p className="text-[13px] text-mute">{partyState(m, plain)}</p>
        {introduced ? <p className="font-mono text-xs text-mute">{plain ? `On ${billDate(introduced, true)}` : introduced}</p> : null}
      </div>
    </div>
  );
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

function split(active: readonly BillCosponsorProps[]): { party: string; n: number }[] {
  const by = new Map<string, number>();
  for (const c of active) by.set(c.party, (by.get(c.party) ?? 0) + 1);
  const rank = (p: string) => (PARTY_ORDER.indexOf(p) < 0 ? 99 : PARTY_ORDER.indexOf(p));
  return [...by.entries()].sort(([a], [b]) => rank(a) - rank(b)).map(([party, n]) => ({ party, n }));
}

export function Cosponsors({ list, open: openMember }: { list: readonly BillCosponsorProps[]; open?: OpenMember }) {
  const plain = usePlain();
  const [open, setOpen] = useState(false);
  const id = useId();
  const active = list.filter((c) => !c.withdrawn);
  const withdrew = list.length - active.length;
  const parts = split(active);
  if (list.length === 0) {
    return (
      <div className="flex flex-col gap-1">
        <p className={LABEL}>Co-sponsors</p>
        <p className="text-[13px]">{plain ? "No one has signed on as a co-sponsor." : "No cosponsors on record."}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <p className={LABEL}>Co-sponsors</p>
      <p className="font-sans text-[17px] leading-tight font-semibold">{plural(active.length, "co-sponsor")}</p>
      <p className="text-[13px] text-mute">
        {parts.map((p) => (plain ? plural(p.n, partyWord(p.party)) : `${p.party} ${p.n}`)).join(" · ")}
        {withdrew > 0 ? <span>{` · ${withdrew} withdrew`}</span> : null}
      </p>
      {active.length > 0 ? (
        <span aria-hidden="true" className="flex h-2 gap-0.5">
          {parts.map((p, i) => <span key={p.party} className={i === 0 ? "bg-bone" : i === parts.length - 1 ? "bg-dim" : "bg-mute"} style={{ flexGrow: p.n }} />)}
        </span>
      ) : null}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={`min-h-11 self-start border-2 px-3 font-mono text-xs uppercase tracking-wider focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral ${open ? "border-bone bg-bone text-on-light" : "border-bone text-bone"}`}
      >
        {open ? "Hide the list" : `Show the ${plural(active.length, "co-sponsor")}${withdrew > 0 ? ` and ${withdrew} who withdrew` : ""}`}
      </button>
      <ul id={id} aria-label="Co-sponsors" hidden={!open} className="flex flex-col">
        {list.map((c) => (
          <li key={c.bioguideId} className="flex flex-col gap-1 border-b border-rule py-2 text-[13px]">
            <p className="m-0 flex flex-wrap items-baseline gap-x-2">
              <Name m={c} open={openMember} className={c.withdrawn ? "text-mute line-through" : "font-semibold"} />
              <span className="text-mute">{partyState(c, plain)}</span>
            </p>
            <p className="m-0 flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-mute">
                {c.date ? (plain ? `Signed on ${billDate(c.date, true)}` : `Signed ${c.date}`) : plain ? "Date not on record" : "No date"}
              </span>
              {c.original ? <span className={BADGE}>{plain ? "From the start" : "Original"}</span> : null}
              {c.withdrawn ? <span className={`${BADGE} border-coral`}>{plain ? `Withdrew ${billDate(c.withdrawn, true)}` : `Withdrew ${c.withdrawn}`}</span> : null}
            </p>
          </li>
        ))}
      </ul>
      {open ? <p className={NOTE}>{plain ? "From Congress.gov, in the order they signed on." : "Congress.gov cosponsor list, by sponsorship date."}</p> : null}
    </div>
  );
}
