"use client";
// "What is <last name> saying about this bill?" on the member card. Only a press calls the server (member_said, through
// Monid); nothing runs on open. Everything it shows is a web result: in a dashed box apart from the filed records, dated,
// linked, with what ran and what it cost, never a line on the map, and never summarised: each post is shown as written.
import { useState, type ReactNode } from "react";
import { openableUrl } from "@/components/evidence/SourceChip";
import { H3, LABEL, NOTE } from "@/components/evidence/style";
import { useEvidenceSize } from "@/components/evidence/size";
import { useCallTool, useHasTool } from "@/components/testing/tool-context";
import { BTN } from "@/components/testing/style";
import { billDate } from "@/lib/bill/words";
import type { MemberProfileProps } from "@/lib/openui/member-schema";
import { usePlain } from "@/lib/plain/wording-context";
import type { Ran, WebHit } from "@/lib/web/search";
import type { SaidPost, SaidReply } from "@/lib/web/member";
import { capturedAt, searchFooter, webLabel } from "./footer";

type State = { s: "idle" } | { s: "busy" } | { s: "done"; reply: SaidReply } | { s: "error"; message: string };

const LINK = "text-[13px] font-semibold leading-snug text-bone underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";
const ITEM = "flex flex-col gap-1.5 border border-dashed border-bone px-2.5 py-2";

function useDay(): (d: string | null) => string {
  const plain = usePlain();
  return (d) => (d === null ? "no date" : plain ? billDate(d, true) : d);
}

const Footer = ({ ran }: { ran: Ran | null }) => (ran ? <p className={NOTE}>{searchFooter(ran)}</p> : null);

function Group({ title, children, ran }: { title: string; children: ReactNode; ran: Ran | null }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h4 className={H3}>{title}</h4>
      {children}
      <Footer ran={ran} />
    </section>
  );
}

function Hit({ hit, via }: { hit: WebHit; via: boolean }) {
  const day = useDay();
  const url = openableUrl(hit.url);
  return (
    <li className={ITEM}>
      <p className="m-0 font-mono text-xs font-bold uppercase tracking-[0.06em] text-bone">{hit.domain}</p>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className={LINK}>
          {hit.title}
          <span className="sr-only"> (opens the page on {hit.domain} in a new tab)</span>
        </a>
      ) : (
        <p className="m-0 text-[13px] font-semibold text-bone">{hit.title}</p>
      )}
      <p className={`m-0 ${NOTE}`}>{webLabel(day(hit.date), via)}</p>
    </li>
  );
}

function Post({ post, via }: { post: SaidPost; via: boolean }) {
  const day = useDay();
  const url = openableUrl(post.url);
  return (
    <li className={ITEM}>
      <p className="m-0 whitespace-pre-line text-[13px] text-bone">{post.text}</p>
      <p className={`m-0 ${NOTE}`}>{webLabel(day(post.date), via)}</p>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className={`${LINK} self-start`}>
          Open the post on X<span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : null}
    </li>
  );
}

const Hits = ({ hits, ran }: { hits: readonly WebHit[]; ran: Ran | null }) => <ul className="m-0 flex list-none flex-col gap-2 p-0">{hits.map((h) => <Hit key={h.url} hit={h} via={ran?.viaMonid === true} />)}</ul>;
const Line = ({ children }: { children: ReactNode }) => <p className="m-0 text-[13px] text-bone">{children}</p>;

/** Said when a search did not answer: never worded as "none found" (rule 5). */
const unknown = (what: string) => `Nothing is known yet: this is not the same as no ${what}.`;

/** What X let the search read, and the part of the asked-for window it did not reach. */
function window(read: NonNullable<SaidReply["posts"]["read"]>, since: string | null, day: (d: string | null) => string): string | null {
  if (since !== null && read.from !== null && read.from > since) return `X returned nothing older than ${day(read.from)}, so posts from ${day(since)} until ${day(read.from)} were not read. X shows a visitor only an account's newest few hundred posts.`;
  return read.partial ? "X shows a visitor only an account's newest few hundred posts, so older posts were not read." : null;
}

function Posts({ p, bill, since }: { p: SaidReply["posts"]; bill: string; since: string | null }) {
  const plain = usePlain();
  const day = useDay();
  const title = p.handle ? `Their posts on X (@${p.handle})` : "Their posts on X";
  const read = p.read;
  const span = read && read.from && read.to ? (plain ? `, from ${day(read.from)} to ${day(read.to)}` : `, ${read.from} to ${read.to}`) : "";
  const reached = read ? window(read, since, day) : null;
  return (
    <Group title={title} ran={p.ran}>
      {p.handle ? <p className={NOTE}>{`Only posts from @${p.handle}, the account congress-legislators lists for this member. Matched by handle: the search returns no X account number.`}</p> : null}
      {p.status === "no_account" ? <Line>No X account is on record in congress-legislators, so posts were not searched.</Line> : null}
      {p.status === "could_not_check" ? <Line>{`Could not check: the X search did not answer. ${unknown("posts")}`}</Line> : null}
      {p.status === "none" ? <Line>No recent posts found about this bill.</Line> : null}
      {p.status === "none" && read && read.count === 0 ? <p className={NOTE}>{`The X search returned no posts from @${p.handle}${since ? ` since ${day(since)}` : ""}.`}</p> : null}
      {p.status === "none" && read && read.count > 0 ? (
        <p className={NOTE}>{plain ? `None of the ${read.count} posts read${span}, name ${bill} or its short title.` : `No posts naming ${bill} or its short title among the ${read.count} posts read${span}.`}</p>
      ) : null}
      {p.status === "ok" ? <ul className="m-0 flex list-none flex-col gap-2 p-0">{p.items.map((x) => <Post key={x.url} post={x} via={p.ran?.viaMonid === true} />)}</ul> : null}
      {p.status === "ok" && read ? <p className={NOTE}>{`${p.items.length} of the ${read.count} posts read${span} name ${bill} or its short title. Reposts and other accounts are left out.`}</p> : null}
      {(p.status === "ok" || p.status === "none") && since ? <p className={NOTE}>{`Only posts dated on or after ${day(since)}, the day ${bill} was introduced, are used.`}</p> : null}
      {reached && read && read.count > 0 ? <p className={NOTE}>{reached}</p> : null}
    </Group>
  );
}

function Site({ s, since, bill }: { s: SaidReply["site"]; since: string; bill: string }) {
  if (s.status === "no_site") return <Group title="Their official website" ran={null}><Line>No official website is on record in congress-legislators.</Line></Group>;
  return (
    <Group title={`Their official website (${s.domain})`} ran={s.ran}>
      {s.status === "could_not_check" ? <Line>{`Could not check: the website search did not answer. ${unknown("pages")}`}</Line> : null}
      {s.status === "none" ? <Line>{`No pages on ${s.domain} with ${bill} or its short title in the title found${since}.`}</Line> : null}
      {s.status === "ok" ? <Hits hits={s.hits} ran={s.ran} /> : null}
      {s.status === "ok" ? <p className={NOTE}>{`Only pages whose title names ${bill} or its short title are shown.`}</p> : null}
    </Group>
  );
}

function News({ n, since }: { n: SaidReply["news"]; since: string }) {
  return (
    <Group title="News" ran={n.ran}>
      <p className={NOTE}>News whose headline names the member, found for the bill. An article may not quote the member.</p>
      {n.status === "could_not_check" ? <Line>{`Could not check: the news search did not answer. ${unknown("news")}`}</Line> : null}
      {n.status === "none" ? <Line>{`No news results found${since}.`}</Line> : null}
      {n.status === "ok" ? <Hits hits={n.hits} ran={n.ran} /> : null}
    </Group>
  );
}

function Done({ reply, retry }: { reply: SaidReply; retry: () => void }) {
  const day = useDay();
  const since = reply.since ? ` since ${day(reply.since)}` : "";
  const failed = [reply.posts.status, reply.site.status, reply.news.status].includes("could_not_check");
  return (
    <section aria-label={`Web results: what ${reply.member} is saying`} className="flex flex-col gap-4 border-2 border-dashed border-bone p-3">
      <p className={`m-0 ${LABEL} font-bold`}>Web results · not filings</p>
      <Posts p={reply.posts} bill={reply.bill} since={reply.since} />
      <Site s={reply.site} since={since} bill={reply.bill} />
      <News n={reply.news} since={since} />
      {reply.savedAt ? <p className={NOTE}>{`Searched ${capturedAt(reply.savedAt)}. This is that saved search, not a new one.`}</p> : null}
      {failed ? <button type="button" className={`${BTN} self-start`} onClick={retry}>Try again</button> : null}
      <p className={NOTE}>Shown as published, with the date and a link. Web results never become lines on the map.</p>
    </section>
  );
}

export function MemberSaid({ m }: { m: MemberProfileProps }) {
  const callTool = useCallTool();
  const can = useHasTool("member_said");
  const [state, setState] = useState<State>({ s: "idle" });
  const onAir = useEvidenceSize() === "large"; // broadcast's large panel is read on air: no buttons (Task 28)
  if (!can || onAir) return null;
  const who = m.lastName ?? m.name;
  const ask = () => {
    setState({ s: "busy" });
    callTool("member_said", { nodeId: m.bill.node, bioguideId: m.bioguideId })
      .then((reply) => setState({ s: "done", reply: reply as SaidReply }))
      .catch((e: unknown) => setState({ s: "error", message: e instanceof Error ? e.message : "The request could not be completed." }));
  };
  return (
    <div className="flex flex-col gap-2 border-t border-rule pt-4 text-bone" data-testid="member-said">
      {state.s === "idle" || state.s === "busy" ? (
        <>
          <button type="button" className={`${BTN} self-start`} disabled={state.s === "busy"} onClick={ask}>
            {state.s === "busy" ? `Searching for what ${who} said…` : `What is ${who} saying about this bill?`}
          </button>
          <p className={NOTE} role={state.s === "busy" ? "status" : undefined}>
            Searches their own X account, their official website and the news through Monid. Web results are not filings.
          </p>
        </>
      ) : state.s === "error" ? (
        <div className="flex flex-col gap-1.5">
          <p className="m-0 text-[13px] font-semibold text-bone">Could not check</p>
          <p className={NOTE}>{state.message}</p>
          <p className={NOTE}>Nothing is known yet: this is not the same as finding nothing.</p>
          <button type="button" className={`${BTN} self-start`} onClick={ask}>Try again</button>
        </div>
      ) : (
        <Done reply={state.reply} retry={ask} />
      )}
    </div>
  );
}
