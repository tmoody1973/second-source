// Task 32: the five screens' words. Every name, number and date comes from the LearnStory (lib/learn/types.ts), written by
// code from checked records. The rest is fixed explanation that names no one. Records and dates only: "lobbied on", never a
// side. A piece the records lack (no bill, no outside firm, no amount) has its own honest wording here, never a blank.
import type { LearnStory, LearnThread } from "@/lib/learn/types";
import { PLAIN_SOURCE_LABEL } from "@/lib/plain/words";

const H2 = "m-0 font-display text-[32px] leading-[1.05] uppercase outline-none lg:text-[44px]";
const BIG = "block font-display text-[64px] leading-none lg:text-[88px]";
/** The words under a big figure: smaller than a screen title, so the figure is the one idea. */
const UNDER = "mt-2 block text-[24px] lg:text-[30px]";
const LEAD = "m-0 text-lg leading-snug lg:text-xl";
const BODY = "m-0 text-[15px] leading-relaxed";
const SMALL = "m-0 text-[13px] leading-relaxed text-mute";
const LINK = "text-coral underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";
const OUTLINE = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";
export const SOLID_BUTTON = `flex min-h-14 items-center border-2 border-bone bg-bone px-5 text-sm font-semibold uppercase tracking-[0.06em] text-on-light ${OUTLINE}`;
export const PLAIN_BUTTON = `min-h-14 rounded-none border-2 border-bone bg-panel px-5 text-sm font-semibold uppercase tracking-[0.06em] text-bone ${OUTLINE}`;
const out = { target: "_blank", rel: "noopener noreferrer" } as const;

export function GuessScreen({ story, onGuess }: { story: LearnStory; onGuess: (g: number) => void }) {
  const lead = story.bill?.gloss ?? story.noBill;
  return (
    <>
      <h2 tabIndex={-1} className={H2}>{story.heading}</h2>
      {lead ? <p className={LEAD}>{lead}</p> : null}
      <div role="group" aria-labelledby="learn-guess" className="mt-4 flex flex-col gap-4">
        <p id="learn-guess" className="m-0 text-2xl font-semibold leading-snug lg:text-[28px]">{story.ask}</p>
        <div className="flex flex-wrap gap-3">
          {story.guesses.map((g) => (
            <button
              key={g.label}
              type="button"
              onClick={() => onGuess(g.value)}
              className={`min-h-16 min-w-32 flex-1 rounded-none border-2 border-bone bg-panel px-5 text-base font-semibold uppercase tracking-[0.06em] text-bone hover:bg-bone hover:text-on-light ${OUTLINE}`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/** Beside the bill's box on the first screen: what Congress.gov says it is, quoted, and which bill this is (and is not). */
export function BillCard({ story }: { story: LearnStory }) {
  const b = story.bill;
  if (!b) return null;
  return (
    <div className="learn-step-in mt-6 flex max-w-[560px] flex-col gap-3 border-l-2 border-bone pl-4">
      <p className={BODY}>{b.line}</p>
      {b.summary ? (
        <blockquote className="m-0">
          <p className={BODY}>Congress&rsquo;s researchers sum it up: &ldquo;{b.summary}&rdquo;</p>
        </blockquote>
      ) : null}
      <p className={SMALL}>
        <a href={b.url} {...out} className={LINK}>Read the bill on Congress.gov</a> · records checked {b.checked}
      </p>
      {b.scope.map((s) => <p key={s} className={SMALL}>{s}</p>)}
    </div>
  );
}

export function WhoScreen({ story, verdict }: { story: LearnStory; verdict: string }) {
  const c = story.count;
  return (
    <>
      <h2 tabIndex={-1} className={H2}>
        <span className={BIG}>{c.names}</span> <span className={UNDER}>{c.unit}</span>
      </h2>
      <p className={LEAD}>{verdict}</p>
      <p className={BODY}>
        <strong>Lobbying</strong> is talking to members of Congress, their staff or federal officials about a law or a rule. Groups that do it, or pay a lobbying firm to do it, must report it on a public government form every three months.
      </p>
      {story.featured.length > 0 ? (
        <>
          <p className={BODY}>{c.lead}</p>
          <ul className="m-0 grid list-none grid-cols-1 gap-x-6 gap-y-2 p-0 sm:grid-cols-2">
            {story.featured.map((f) => (
              <li key={f.name} className="text-[13px] font-semibold">
                <a href={f.url} {...out} className={`${LINK} phone:inline-flex phone:min-h-11 phone:items-center`}>{f.name}</a>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {c.shown ? <p className={BODY}>{c.shown}</p> : null}
      <p className={SMALL}>{c.how}</p>
    </>
  );
}

function HiredFirm({ story, t }: { story: LearnStory; t: LearnThread & { firm: string } }) {
  const label = story.bill?.label;
  return (
    <>
      <h2 tabIndex={-1} className={H2}>Many hire a lobbying firm</h2>
      <p className={LEAD}>{t.short} hired a lobbying firm, {t.firm}.</p>
      <p className={BODY}>
        The firm fills in the government form. The form names {t.short} as the client that hired it, and lists {label ? `${label} among the things it lobbied on` : "what it lobbied on"}.
      </p>
      <ol className="m-0 flex list-none flex-col gap-2 border-l-2 border-bone p-0 pl-4 text-[15px]">
        {label ? <li><strong>{label}</strong>: the bill named on the form</li> : null}
        <li><strong>{t.client}</strong>: the organization that hired the firm</li>
        <li><strong>{t.firm}</strong>: the firm that filed the form</li>
      </ol>
      {story.inHouse ? (
        <p className={BODY}>
          Not everyone hires a firm. Some file their own forms, like{" "}
          <a href={story.inHouse.url} {...out} className={LINK}>{story.inHouse.name}</a>.
        </p>
      ) : null}
    </>
  );
}

function OwnForms({ story, t }: { story: LearnStory; t: LearnThread }) {
  const label = story.bill?.label;
  return (
    <>
      <h2 tabIndex={-1} className={H2}>Some file their own forms</h2>
      <p className={LEAD}>{t.client} files its own forms, with no outside lobbying firm.</p>
      <p className={BODY}>
        Its own staff fill in the government form. The form names {t.client} as both the one filing and the client, and lists {label ? `${label} among the things it lobbied on` : "what it lobbied on"}.
      </p>
      <ol className="m-0 flex list-none flex-col gap-2 border-l-2 border-bone p-0 pl-4 text-[15px]">
        {label ? <li><strong>{label}</strong>: the bill named on the form</li> : null}
        <li><strong>{t.client}</strong>: the organization that filed its own form</li>
      </ol>
      {story.hired ? (
        <p className={BODY}>
          Others hire a lobbying firm, like{" "}
          <a href={story.hired.url} {...out} className={LINK}>{story.hired.name}</a>, whose form was filed by {story.hired.firm}.
        </p>
      ) : null}
    </>
  );
}

export function HowScreen({ story }: { story: LearnStory }) {
  const t = story.thread;
  if (!t) return null;
  return t.firm !== null ? <HiredFirm story={story} t={{ ...t, firm: t.firm }} /> : <OwnForms story={story} t={t} />;
}

export function HowMuchScreen({ story }: { story: LearnStory }) {
  const t = story.thread;
  if (!t) return null;
  return (
    <>
      {t.amount ? (
        <h2 tabIndex={-1} className={H2}>
          <span className={BIG}>{t.amount}</span> <span className={UNDER}>{t.under}</span>
        </h2>
      ) : (
        <h2 tabIndex={-1} className={H2}>No dollar amount</h2>
      )}
      <p className={LEAD}>{t.sentence}</p>
      <p className={BODY}>{t.caveat}</p>
      {t.activity ? <blockquote className="m-0 border-l-2 border-bone pl-4 font-mono text-[13px] leading-relaxed">{`“${t.activity}”`}</blockquote> : null}
      <p className={SMALL}>
        <a href={t.url} {...out} className={`${LINK} text-[15px] font-semibold`}>{PLAIN_SOURCE_LABEL}</a>
        {t.posted ? ` · filed ${t.posted}` : null}
      </p>
    </>
  );
}

/** The way on from the last screen: back to the map it was opened from, or the normal search with a question typed in; for a
 *  story about one bill, "Show on the map" opens the workspace and draws that bill's map from its filings (/?bill=…, no model). */
export function WayOn({ story, onClose }: { story: LearnStory; onClose?: () => void }) {
  const bill = story.search?.bill;
  return (
    <>
      {onClose ? <button type="button" onClick={onClose} className={SOLID_BUTTON}>Back to the map</button> : null}
      {!onClose && story.search ? <a href={story.search.href} className={SOLID_BUTTON}>{story.search.label}</a> : null}
      {bill ? (
        // WCAG 2.5.3: the visible words open the accessible name, whole. An aria-label, not a hidden span: Chrome puts a space
        // before a positioned span's text ("Show on the map , S. 1367"), which jsdom does not show (Task 5 real-browser check).
        <a href={`/?bill=${bill}`} rel="nofollow" aria-label={`Show on the map, ${story.bill?.label ?? "this bill"}`} className={`${PLAIN_BUTTON} flex items-center`}>
          Show on the map
        </a>
      ) : null}
    </>
  );
}

export function UnknownsScreen({ story, onRestart, onClose }: { story: LearnStory; onRestart: () => void; onClose?: () => void }) {
  const short = story.thread?.short ?? "an organization";
  const b = story.bill;
  const items: readonly [string, string][] = [
    ["Which side", b ? `The form says ${short} lobbied on ${b.label}. It does not say which side ${short} took.` : `The forms say what ${short} lobbied on. They do not say which side it took.`],
    ["What was said", story.unknowns.contacted
      ? `The form lists who was contacted: ${story.unknowns.contacted}. It does not say which people, or what was said.`
      : "A form lists which parts of government were contacted. It does not say which people, or what was said."],
    ["Whether it made a difference", b?.latestAction
      ? `The latest action on ${b.label} is dated ${b.latestAction} A lobbying form cannot show whether lobbying changed anything.`
      : "A lobbying form cannot show whether lobbying changed anything."],
  ];
  return (
    <>
      <h2 tabIndex={-1} className={H2}>What the forms don&rsquo;t say</h2>
      <ul className="m-0 flex list-none flex-col gap-5 p-0">
        {items.map(([h, p]) => (
          <li key={h} className="border-l-2 border-bone pl-4">
            <h3 className="m-0 font-display text-base uppercase">{h}</h3>
            <p className={`${BODY} mt-1`}>{p}</p>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <WayOn story={story} onClose={onClose} />
        <button type="button" onClick={onRestart} className={PLAIN_BUTTON}>Start over</button>
      </div>
    </>
  );
}

/** No checked lobbying form at all: one screen that says so, and draws nothing (product rule 5). */
export function EmptyScreen({ story, onClose }: { story: LearnStory; onClose?: () => void }) {
  return (
    <>
      <h2 tabIndex={-1} className={H2}>{story.heading}</h2>
      <p className={LEAD}>{story.empty}</p>
      <BillCard story={story} />
      <div className="flex flex-wrap gap-3">
        <WayOn story={story} onClose={onClose} />
      </div>
    </>
  );
}
