// Task 32a: the five screens' words. Every name, number and date comes from the LearnStory (lib/learn/story.ts), written by
// code from saved records. The rest is fixed explanation that names no one. Records and dates only: "lobbied on", never a side.
import type { LearnStory } from "@/lib/learn/story";
import { PLAIN_SOURCE_LABEL } from "@/lib/plain/words";

const H2 = "m-0 font-display text-[32px] leading-[1.05] uppercase outline-none lg:text-[44px]";
const BIG = "block font-display text-[64px] leading-none lg:text-[88px]";
/** The words under a big figure: smaller than a screen title, so the figure is the one idea. */
const UNDER = "mt-2 block text-[24px] lg:text-[30px]";
const LEAD = "m-0 text-lg leading-snug lg:text-xl";
const BODY = "m-0 text-[15px] leading-relaxed";
const SMALL = "m-0 text-[13px] leading-relaxed text-mute";
const LINK = "text-coral underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";
const out = { target: "_blank", rel: "noopener noreferrer" } as const;

export function GuessScreen({ story, onGuess }: { story: LearnStory; onGuess: (g: number) => void }) {
  const b = story.bill;
  return (
    <>
      <h2 tabIndex={-1} className={H2}>{`${b.label}: the ${b.title}`}</h2>
      <p className={LEAD}>{b.gloss}</p>
      <div role="group" aria-labelledby="learn-guess" className="mt-4 flex flex-col gap-4">
        <p id="learn-guess" className="m-0 text-2xl font-semibold leading-snug lg:text-[28px]">How many companies and groups lobbied on it?</p>
        <div className="flex flex-wrap gap-3">
          {story.guesses.map((g) => (
            <button
              key={g.label}
              type="button"
              onClick={() => onGuess(g.value)}
              className="min-h-16 min-w-32 flex-1 rounded-none border-2 border-bone bg-panel px-5 text-base font-semibold uppercase tracking-[0.06em] text-bone hover:bg-bone hover:text-on-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/** Beside the bill's box on the first screen: what Congress.gov says it is, quoted, and which namesakes are left out. */
export function BillCard({ story }: { story: LearnStory }) {
  const b = story.bill;
  return (
    <div className="learn-step-in mt-6 flex max-w-[560px] flex-col gap-3 border-l-2 border-bone pl-4">
      <p className={BODY}>{b.line}</p>
      <blockquote className="m-0">
        <p className={BODY}>Congress&rsquo;s researchers sum it up: &ldquo;{b.summary}&rdquo;</p>
      </blockquote>
      <p className={SMALL}>
        <a href={b.url} {...out} className={LINK}>Read the bill on Congress.gov</a> · records checked {b.checked}
      </p>
      <p className={SMALL}>
        Four bills in this Congress are called the NO FAKES Act. This story follows {b.label} only: {b.namesakes} are left out, and a form counts only when it names {b.label}.
      </p>
    </div>
  );
}

export function WhoScreen({ story, verdict }: { story: LearnStory; verdict: string }) {
  const c = story.count;
  return (
    <>
      <h2 tabIndex={-1} className={H2}>
        <span className={BIG}>{c.names}</span> <span className={UNDER}>company and group names</span>
      </h2>
      <p className={LEAD}>{verdict}</p>
      <p className={BODY}>
        <strong>Lobbying</strong> is talking to members of Congress, their staff or federal officials about a law or a rule. Groups that do it, or pay a lobbying firm to do it, must report it on a public government form every three months.
      </p>
      <p className={BODY}>Forms that name {story.bill.label}, {c.months}, include some names you may know:</p>
      <ul className="m-0 grid list-none grid-cols-1 gap-x-6 gap-y-2 p-0 sm:grid-cols-2">
        {story.featured.map((f) => (
          <li key={f.name} className="text-[13px] font-semibold">
            <a href={f.url} {...out} className={LINK}>{f.name}</a>
          </li>
        ))}
      </ul>
      <p className={SMALL}>{c.how}</p>
    </>
  );
}

export function HowScreen({ story }: { story: LearnStory }) {
  const t = story.thread;
  return (
    <>
      <h2 tabIndex={-1} className={H2}>Many hire a lobbying firm</h2>
      <p className={LEAD}>{t.short} hired a lobbying firm, {t.firm}.</p>
      <p className={BODY}>The firm fills in the government form. The form names {t.short} as the client that hired it, and lists {story.bill.label} among the things it lobbied on.</p>
      <ol className="m-0 flex list-none flex-col gap-2 border-l-2 border-bone p-0 pl-4 text-[15px]">
        <li><strong>{story.bill.label}</strong>: the bill named on the form</li>
        <li><strong>{t.client}</strong>: the organization that hired the firm</li>
        <li><strong>{t.firm}</strong>: the firm that filed the form</li>
      </ol>
      <p className={BODY}>
        Not everyone hires a firm. Some file their own forms, like{" "}
        <a href={story.inHouse.url} {...out} className={LINK}>{story.inHouse.name}</a>.
      </p>
    </>
  );
}

export function HowMuchScreen({ story }: { story: LearnStory }) {
  const t = story.thread;
  return (
    <>
      <h2 tabIndex={-1} className={H2}>
        <span className={BIG}>{t.amount}</span> <span className={UNDER}>paid to the firm</span>
      </h2>
      <p className={LEAD}>{t.sentence}</p>
      <p className={BODY}>{t.caveat}</p>
      <blockquote className="m-0 border-l-2 border-bone pl-4 font-mono text-[13px] leading-relaxed">{`“${t.activity}”`}</blockquote>
      <p className={SMALL}>
        <a href={t.url} {...out} className={`${LINK} text-[15px] font-semibold`}>{PLAIN_SOURCE_LABEL}</a> · filed {t.posted}
      </p>
    </>
  );
}

export function UnknownsScreen({ story, onRestart }: { story: LearnStory; onRestart: () => void }) {
  const t = story.thread;
  const b = story.bill;
  const items: readonly [string, string][] = [
    ["Which side", `The form says ${t.short} lobbied on ${b.label}. It does not say which side ${t.short} took.`],
    ["What was said", `The form lists who was contacted: ${story.unknowns.contacted}. It does not say which people, or what was said.`],
    ["Whether it made a difference", `The latest action on ${b.label} is dated ${b.latestAction} A lobbying form cannot show whether lobbying changed anything.`],
  ];
  // The short title and the number: "Who lobbied on the NO FAKES Act (S. 1367)?". The server reads a bare number as the current Congress.
  const q = encodeURIComponent(`Who lobbied on the ${b.title.replace(/ of \d{4}$/, "")} (${b.label})?`);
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
        <a href={`/?q=${q}`} className="flex min-h-14 items-center border-2 border-bone bg-bone px-5 text-sm font-semibold uppercase tracking-[0.06em] text-on-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">
          Search the records yourself
        </a>
        <button type="button" onClick={onRestart} className="min-h-14 rounded-none border-2 border-bone bg-panel px-5 text-sm font-semibold uppercase tracking-[0.06em] text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">
          Start over
        </button>
      </div>
    </>
  );
}
