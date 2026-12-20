import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { EXAMPLES } from "@/lib/examples";
import { DemoFilm } from "./DemoFilm";
import { DEMO_VIDEO_ID } from "./video";

export const metadata: Metadata = {
  title: "Welcome · Second Source",
  description: "Second Source turns one question about lobbying into a map where every solid line opens the government form behind it.",
};

const REPO = "https://github.com/tmoody1973/second-source";
const LINK = "text-bone underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";
const BAR = "m-0 bg-bone px-5 py-3 font-display text-xl uppercase leading-tight tracking-wide text-panel md:px-8 md:text-2xl";
const BODY = "m-0 text-base leading-relaxed text-bone";
const SECTION = "mx-auto flex w-full max-w-[1100px] flex-col";
const BUTTON = "inline-flex min-h-14 items-center justify-center border-2 border-bone bg-bone px-8 font-display text-lg uppercase tracking-wide text-panel hover:bg-ground hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";

type Rule = { title: string; body: string; img?: { src: string; alt: string }; quote?: string };

const RULES: readonly Rule[] = [
  {
    title: "A solid line is one filed form",
    body: "A filing is one report on a public government form, filed by a lobbying firm or a company that lobbies. Point at a solid line and the map offers to open that exact form on lda.gov, the government's lobbying disclosure site.",
    img: { src: "/welcome/receipt.webp", alt: "A line on the map of Continental Strategy, a lobbying firm, with a tooltip naming the report, its dollar figure and an Open the government form link." },
  },
  {
    title: "A dashed line is a guess, not yet checked",
    body: "Dashed means a guess, not yet checked. The legend on every map says it: a dashed line joins two boxes with similar names that are not confirmed to be one company. In this saved board the committee, a group of senators on one subject, is drawn as a dashed box.",
    img: { src: "/welcome/board.webp", alt: "A committee board for the Senate Banking Committee: a coral-outlined dashed committee box on the map, and a side panel with a table of members." },
  },
  {
    title: "A web result is not a filing",
    body: "News and other web pages are fetched through Monid and labelled as web results. They sit in their own part of the panel, in a dashed box. They never become a line on the map.",
    quote: "Web results, not filings. They never become lines on the map, change a count or settle a lead.",
  },
  {
    title: "No records found means nothing is drawn",
    body: "A PAC is a political action committee, a fund that gives to campaigns. When a source has nothing, the table says so in words, and the map does not draw a line to fill the gap. The same panel lists what it did not count.",
    img: { src: "/welcome/not-counted.webp", alt: "A table of senators where the PAC column reads No records found for some members, and other rows say Not counted with the reason." },
  },
];

function RuleRow({ rule }: { rule: Rule }) {
  return (
    <li className="grid gap-5 border-t-2 border-bone py-8 first:border-t-0 md:grid-cols-2 md:gap-10">
      <div className="flex flex-col gap-3">
        <h3 className="m-0 font-display text-lg uppercase leading-snug tracking-wide md:text-xl">{rule.title}</h3>
        <p className={BODY}>{rule.body}</p>
        {rule.quote && (
          <blockquote className="m-0 border-2 border-dashed border-bone bg-panel p-4">
            <p className="m-0 font-mono text-sm leading-relaxed text-bone">{rule.quote}</p>
            <p className="m-0 mt-2 text-sm text-mute">The app&apos;s own words, from the panel where web results sit.</p>
          </blockquote>
        )}
      </div>
      {rule.img && (
        <Image src={rule.img.src} alt={rule.img.alt} width={1600} height={900} unoptimized className="h-auto w-full border-2 border-bone" sizes="(min-width: 768px) 520px, 100vw" />
      )}
    </li>
  );
}

const TERMS: readonly (readonly [string, string])[] = [
  ["Tap a box", "The side panel opens for it: who filed, what was reported, and the forms behind each figure."],
  ["Expand", "Reads the panel at full size. A Back to map button returns you to the map."],
  ["Show the code", "Opens the OpenUI the model wrote, as it arrived. Point at a line and the box it drew lights up."],
  ["Share", "Makes a link that reopens the saved map for anyone. It replays the saved records and makes no new search."],
  ["On a phone", "The panel becomes a bottom sheet you pull up over the map."],
];

export default function Welcome() {
  return (
    <div className="flex min-h-dvh flex-col bg-ground text-bone selection:bg-coral selection:text-ground">
      <style>{`@media (prefers-reduced-motion: no-preference){.welcome-draw{animation:welcome-draw .8s cubic-bezier(.16,1,.3,1) .15s both}}@keyframes welcome-draw{from{transform:scaleX(0)}to{transform:scaleX(1)}}`}</style>
      <header className="flex min-h-16 shrink-0 items-center gap-5 border-b border-rule bg-panel px-5 py-3 md:px-8">
        <span className="font-display text-[22px] leading-none uppercase text-bone">Second Source</span>
        <Link href="/about" className={`ml-auto inline-flex min-h-11 items-center text-sm ${LINK}`}>About</Link>
      </header>

      <main className="flex flex-col gap-16 px-5 pb-20 pt-10 md:gap-24 md:px-8 md:pt-16">
        <section aria-labelledby="welcome-title" className={`${SECTION} gap-8`}>
          <div className="flex max-w-3xl flex-col">
            <h1 id="welcome-title" className="m-0 font-display text-4xl uppercase leading-[1.05] tracking-tight md:text-6xl">Every line on the map is a filed form.</h1>
            <div className="welcome-draw mt-4 h-1.5 w-32 origin-left bg-coral" />
          </div>
          <p className={`${BODY} max-w-[60ch] text-lg`}>
            Second Source follows lobbying in the public record. Ask one question and a map appears, with a side panel beside it. Each solid line opens the government form behind it.
          </p>
          <div>
            <Link href="/" className={BUTTON}>Launch</Link>
          </div>
          <div className="flex flex-col gap-3">
            <DemoFilm videoId={DEMO_VIDEO_ID} />
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
              <p className="m-0 text-sm text-mute">Narration is an AI-generated voice.</p>
              {DEMO_VIDEO_ID && (
                <a href={`https://www.youtube.com/watch?v=${DEMO_VIDEO_ID}`} className={`inline-flex min-h-11 items-center text-sm ${LINK}`}>Watch on YouTube</a>
              )}
            </div>
          </div>
        </section>

        <section aria-labelledby="honest" className={SECTION}>
          <h2 id="honest" className={BAR}>How it keeps you honest</h2>
          <ul className="m-0 flex list-none flex-col border-2 border-t-0 border-bone p-5 md:px-8">
            {RULES.map((r) => <RuleRow key={r.title} rule={r} />)}
          </ul>
          <p className={`${BODY} mt-6 max-w-[65ch]`}>
            The screens state records and dates only. A form shows that a client was lobbied on a bill; it does not show which side was taken or what was said, and the map never claims to.
          </p>
        </section>

        <section aria-labelledby="start" className={SECTION}>
          <h2 id="start" className={BAR}>Start here</h2>
          <div className="grid gap-10 border-2 border-t-0 border-bone p-5 md:grid-cols-2 md:p-8">
            <div className="flex flex-col gap-6">
              <h3 className="m-0 font-display text-lg uppercase tracking-wide md:text-xl">Three ways in</h3>
              <ul className="m-0 flex list-none flex-col gap-5 p-0">
                <li className="flex flex-col gap-1">
                  <strong className="font-display text-base uppercase tracking-wide">Take the walkthrough</strong>
                  <span className={BODY}>Five short screens on one real bill. It starts with a guess, how many companies and groups lobbied on it, then shows the answer from the forms.</span>
                </li>
                <li className="flex flex-col gap-1">
                  <strong className="font-display text-base uppercase tracking-wide">Search a topic</strong>
                  <span className={BODY}>Type a topic and the app lists real bills with those words in their titles. Press Show on the map and the bill is drawn from its filings.</span>
                </li>
                <li className="flex flex-col gap-1">
                  <strong className="font-display text-base uppercase tracking-wide">Ask your own question</strong>
                  <span className={BODY}>Type a sentence in the top bar. A new question runs the model, so it takes longer than a saved example. Opening a saved example below runs no new search.</span>
                </li>
              </ul>
            </div>
            <Image src="/welcome/walkthrough.webp" alt="Walkthrough screen two of five: the number 58 with the line 'You guessed about 20. The forms name 58', beside a map of the first company and group names." width={1600} height={900} unoptimized className="h-auto w-full self-start border-2 border-bone" sizes="(min-width: 768px) 520px, 100vw" />
          </div>
          <div className="mt-10 grid gap-10 md:grid-cols-2">
            <div className="flex flex-col gap-4">
              <h3 className="m-0 font-display text-lg uppercase tracking-wide md:text-xl">Once you have a map</h3>
              <dl className="m-0 flex flex-col gap-4">
                {TERMS.map(([t, d]) => (
                  <div key={t} className="flex flex-col gap-1">
                    <dt className="font-mono text-sm uppercase tracking-wider text-mute">{t}</dt>
                    <dd className={`${BODY} m-0`}>{d}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <Image src="/welcome/code.webp" alt="The Show the code drawer open beside a saved map: OpenUI Lang statements for the map and panel, above the Continental Strategy panel." width={1600} height={900} unoptimized className="h-auto w-full self-start border-2 border-bone" sizes="(min-width: 768px) 520px, 100vw" />
          </div>
        </section>

        <section aria-labelledby="built" className={SECTION}>
          <h2 id="built" className={BAR}>How it is built</h2>
          <dl className="m-0 flex flex-col gap-8 border-2 border-t-0 border-bone p-5 md:p-8">
            <div className="flex flex-col gap-2">
              <dt className="font-display text-lg uppercase tracking-wide">OpenUI</dt>
              <dd className={`${BODY} m-0 max-w-[65ch]`}>OpenUI is a small language for describing screens. The model writes OpenUI Lang and the app draws it live. Names and dollar amounts are filled in by code from the filings, and the model never types them.</dd>
            </div>
            <div className="flex flex-col gap-2">
              <dt className="font-display text-lg uppercase tracking-wide">Monid</dt>
              <dd className={`${BODY} m-0 max-w-[65ch]`}>Monid fetches web context. Every result is labelled as a web result, kept apart from the filings, and never drawn as a solid line.</dd>
            </div>
            <div className="flex flex-col gap-2">
              <dt className="font-display text-lg uppercase tracking-wide">Latent Trace</dt>
              <dd className={`${BODY} m-0 max-w-[65ch]`}>
                The investigation method and the lobbying screens come from the{" "}
                <a href="https://github.com/latentrace/toolkit" className={LINK}>Latent Trace toolkit</a>. Its code is licensed under the{" "}
                <a href="https://www.apache.org/licenses/LICENSE-2.0" className={LINK}>Apache License, Version 2.0</a>, and its documentation
                under <a href="https://creativecommons.org/licenses/by/4.0/" className={LINK}>CC BY 4.0</a>. Second Source does not use the Latent Trace mark.
              </dd>
            </div>
          </dl>
        </section>
      </main>

      <footer className="border-t-2 border-bone bg-panel px-5 py-10 md:px-8">
        <div className={`${SECTION} gap-8 md:flex-row md:justify-between`}>
          <nav aria-label="Second Source links" className="flex flex-col gap-1">
            <Link href="/" className={`inline-flex min-h-11 items-center ${LINK}`}>Open the live app</Link>
            <Link href="/about" className={`inline-flex min-h-11 items-center ${LINK}`}>About and credit</Link>
            <a href={REPO} className={`inline-flex min-h-11 items-center ${LINK}`}>Source code on GitHub</a>
          </nav>
          <nav aria-label="Saved examples" className="flex max-w-[52ch] flex-col gap-1">
            <p className="m-0 font-mono text-sm uppercase tracking-wider text-mute">Saved examples, no new search</p>
            {EXAMPLES.map((e) => (
              <Link key={e.shareId} href={`/s/${e.shareId}`} className={`inline-flex min-h-11 items-center ${LINK}`}>{e.question}</Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
