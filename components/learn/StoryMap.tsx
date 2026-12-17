// Task 32a: the workspace map, drawn small and by hand for the walkthrough, one column per screen: the bill (screen 1), who
// lobbied on it (2), the firm one of them hired (3), what the firm reported (4). The same boxes, words and rules as the big
// map: a solid line is one filed form, and its square opens that form. Columns sit side by side from 1024px, stacked below.
import type { ReactNode } from "react";
import type { LearnStory } from "@/lib/learn/story";

/** How many organizations the map draws: the thread's, then the first featured names. */
export const MAP_ORGS = 5;
const MID = "top-10"; // every line meets its boxes 40px down, where a one-line name's centre sits

function Box({ kind, label, figure, tone = "normal", children }: { kind: "bill" | "client" | "firm"; label: string; figure?: string; tone?: "normal" | "selected" | "quiet"; children: string }) {
  const edge = tone === "selected" ? "border-coral" : tone === "quiet" ? "border-dim text-mute" : "border-bone";
  return (
    <div data-box={kind} className={`map-box-in relative z-10 flex min-h-20 w-full shrink-0 flex-col justify-center gap-1 border-2 bg-panel px-3 py-3 ${edge} ${kind === "client" ? "lg:w-[220px]" : "lg:w-[180px]"}`}>
      <span className="break-words font-body text-[13px] font-bold leading-tight">{children}</span>
      {figure ? <span className="font-body text-xs leading-tight">{figure}</span> : null}
      <span className="font-mono text-xs uppercase tracking-wider">{label}</span>
    </div>
  );
}

/** The square on a solid line: a 44px link around a 12px square, centred on the line. */
function Square({ href, from, to, how, at }: { href: string; from: string; to: string; how: string; at: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`From ${from} to ${to}, ${how}. Opens the form.`}
      title="Opens the government form"
      className={`absolute z-20 flex h-11 w-11 items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-coral ${at}`}
    >
      <span className="block h-3 w-3 bg-bone" />
    </a>
  );
}

const line = "pointer-events-none absolute bg-bone";

/** One organization's row: a stub off the trunk (rows after the first), its box, and, for the thread, the firm. */
function OrgRow({ first, last, children, square }: { first: boolean; last: boolean; children: ReactNode; square: ReactNode }) {
  return (
    <li className="relative pb-3 pl-14">
      {/* the trunk at x 28: down from this row's line to the next row, and up from the row above */}
      {!last ? <span className={`${line} left-7 ${MID} bottom-0 w-0.5`} /> : null}
      {!first ? <span className={`${line} left-7 top-0 h-10 w-0.5`} /> : null}
      {first ? <span className={`${line} left-7 -top-6 h-16 w-0.5 lg:hidden`} /> : null}
      {/* the stub into the box; the first row's runs from the bill, which sits beside it from 1024px */}
      <span className={`${line} ${MID} h-0.5 ${first ? "left-7 w-7 lg:left-0 lg:w-14" : "left-7 w-7"}`} />
      {square}
      {children}
    </li>
  );
}

export function StoryMap({ story, step }: { story: LearnStory; step: number }) {
  const t = story.thread;
  const orgs = [{ name: t.client, url: t.url }, ...story.featured.slice(0, MAP_ORGS - 1)];
  const more = story.count.names - orgs.length;
  const focus = step >= 3; // from HOW on, the story follows one organization; the rest step back
  return (
    <figure aria-label={`Map of ${story.bill.label}: ${["the bill", "who lobbied on it", "the firm one of them hired", "what the firm reported", "what the forms show"][step - 1]}`} className="m-0">
      <div className="flex flex-col lg:flex-row lg:items-start">
        <Box kind="bill" label="Bill">{`${story.bill.label} ${story.bill.title}`}</Box>
        {step >= 2 ? (
          <div className="mt-6 lg:mt-0">
            <ol className="m-0 list-none p-0">
              {orgs.map((o, i) => {
                const thread = i === 0;
                return (
                  <OrgRow
                    key={o.name}
                    first={i === 0}
                    last={i === orgs.length - 1}
                    square={<Square href={o.url} from={story.bill.label} to={o.name} how="lobbied on" at="left-5 top-[18px]" />}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start">
                      <Box kind="client" label="Company or group" tone={focus ? (thread ? "selected" : "quiet") : "normal"} figure={thread && step >= 4 ? t.box : undefined}>{o.name}</Box>
                      {thread && step >= 3 ? (
                        <div className="flex flex-col lg:flex-row lg:items-start">
                          <span className="relative block h-12 w-full lg:h-20 lg:w-14">
                            <span className={`${line} left-7 top-0 h-12 w-0.5 lg:left-0 lg:top-10 lg:h-0.5 lg:w-14`} />
                            <Square href={t.url} from={t.firm} to={t.client} how="hired" at="left-[6px] top-[2px] lg:left-[6px] lg:top-[18px]" />
                          </span>
                          <Box kind="firm" label="Lobbying firm">{t.firm}</Box>
                        </div>
                      ) : null}
                    </div>
                  </OrgRow>
                );
              })}
            </ol>
            <p className="m-0 pl-14 font-mono text-xs uppercase tracking-wider text-mute">+ {more} more names</p>
          </div>
        ) : null}
      </div>
      <figcaption className="mt-5 flex flex-wrap gap-x-5 gap-y-1 font-body text-[13px] text-mute">
        <span>Solid line: one government form backs it</span>
        <span>Square on a line: opens its form</span>
      </figcaption>
    </figure>
  );
}
