"use client";
// The 64px bar over the workspace (mockup 01): wordmark, the one ask box, and who the screen is built for.
import Link from "next/link";
import type { ReactNode } from "react";
import { AskBox } from "@/components/controls/AskBox";
import { PersonSwitch } from "@/components/controls/PersonSwitch";
import type { Person } from "@/lib/openui/persons-core";
import { PHONE_QUERY } from "@/lib/workspace/sheet-snap";
import { useMediaQuery } from "@/lib/workspace/use-media-query";
import { PhoneMenu } from "./PhoneMenu";

/** `codeOpen`/`onCode`: the "Show the code" drawer (Task 24b), which `codeFor` names. */
/** `share`: the Share control, once there is an investigation. `saved`: a shared link's read-only bar (shares wave). */
type TopBarProps = { initialQuestion?: string; onAsk: (question: string) => void; person: Person; onPerson: (p: Person) => void; codeOpen?: boolean; onCode?: () => void; codeFor?: string; share?: ReactNode; saved?: { question: string; savedOn: string } };

const LINK = "text-[13px] text-bone underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";

export function TopBar(props: TopBarProps) {
  const phone = useMediaQuery(PHONE_QUERY); // also a phone held sideways (lib/workspace/sheet-snap.ts); false on the server
  return phone ? <PhoneTopBar {...props} /> : <WideTopBar {...props} />;
}

function WideTopBar({ initialQuestion = "", onAsk, person, onPerson, codeOpen = false, onCode, codeFor, share, saved }: TopBarProps) {
  return (
    // Below md the bar wraps onto more lines (final review a11y, Task 6 L64): at 390 px Share sat over the ask box's Submit.
    // Below md this bar is only what the server sends a phone before the page wakes up (phone plan Task 3, fix round 1): the
    // right-hand controls wait for the phone bar's Menu, and the wordmark row is 44 px tall, so the swap does not move the page.
    <header className="flex min-h-16 shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-rule bg-panel px-6 py-2 md:h-16 md:flex-nowrap md:py-0 max-md:py-1.5">
      <h1 className="m-0 shrink-0 text-[22px] leading-none font-normal max-md:flex max-md:min-h-11 max-md:items-center">Second Source</h1>
      {saved ? (
        <div className="flex min-w-0 flex-1 items-center gap-4 max-md:basis-full">
          <p className="m-0 min-w-0 truncate text-[15px] text-bone" title={saved.question}>{saved.question}</p>
          <p className="m-0 shrink-0 border-2 border-coral px-2 py-1 font-mono text-xs uppercase tracking-[0.08em] text-bone">Saved {saved.savedOn}</p>
        </div>
      ) : (
        <AskBox key={initialQuestion} initial={initialQuestion} compact label="Ask a question, or enter a bill, name or company" placeholder="Try: Who lobbied on the NO FAKES Act (S. 1367)?" onSubmit={onAsk} />
      )}
      <div className="ml-auto flex min-w-0 flex-wrap items-center gap-4 md:shrink-0 md:flex-nowrap max-md:hidden">
        {share}
        {onCode ? (
          <button
            type="button"
            aria-expanded={codeOpen}
            aria-controls={codeOpen ? codeFor : undefined}
            onClick={onCode}
            className={`min-h-11 border-2 px-3 font-mono text-xs uppercase tracking-wider focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral ${codeOpen ? "border-coral text-bone" : "border-bone text-bone"}`}
          >
            Show the code
          </button>
        ) : null}
        {saved ? <Link href="/" className={LINK}>Ask your own question</Link> : <PersonSwitch variant="select" selected={person} onSelect={onPerson} />}
        <Link href="/about" className={LINK}>About</Link>
      </div>
    </header>
  );
}

const SAVED_LINE = "flex min-w-0 flex-1 items-center gap-4";
// -my-2: the 44 px tap box overlaps the gaps above and below (16 px each), so the words sit as far apart as the buttons do.
const MENU_LINK = `${LINK} -my-2 inline-flex min-h-11 min-w-11 items-center`;

/**
 * A phone (phone plan Task 3): the wordmark and one Menu button, then the ask box (or a saved link's question and badge) across the
 * screen. Share, Show the code, the person switch (or Ask your own question) and About are in the menu, in the desktop bar's order.
 * Sideways (768 px or wider) the ask box fits between the wordmark and the Menu button, so the bar is one row.
 */
function PhoneTopBar({ initialQuestion = "", onAsk, person, onPerson, codeOpen = false, onCode, codeFor, share, saved }: TopBarProps) {
  return (
    <header className="relative flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule bg-panel py-1.5 pr-[max(1.5rem,env(safe-area-inset-right))] pl-[max(1.5rem,env(safe-area-inset-left))]">
      <h1 className="m-0 shrink-0 text-[22px] leading-none font-normal">Second Source</h1>
      {/* Before the ask box in the page, so Tab meets it where the eye does on an upright phone; sideways it moves to the end. */}
      <PhoneMenu className="ml-auto md:order-last">
          {(close) => (
            <>
              {share ? <div className="w-full">{share}</div> : null}
              {onCode ? (
                <button
                  type="button"
                  aria-expanded={codeOpen}
                  aria-controls={codeOpen ? codeFor : undefined}
                  onClick={() => {
                    onCode();
                    close(); // the drawer opens in the side panel, which the menu would cover
                  }}
                  className={`min-h-11 border-2 px-3 font-mono text-xs uppercase tracking-wider focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral ${codeOpen ? "border-coral text-bone" : "border-bone text-bone"}`}
                >
                  Show the code
                </button>
              ) : null}
              {saved ? <Link href="/" className={MENU_LINK}>Ask your own question</Link> : <PersonSwitch variant="select" selected={person} onSelect={onPerson} />}
              <Link href="/about" className={MENU_LINK}>About</Link>
            </>
          )}
      </PhoneMenu>
      <div className="flex min-w-0 flex-1 max-md:basis-full">
        {saved ? (
          <div className={SAVED_LINE}>
            <p className="m-0 min-w-0 truncate text-[15px] text-bone" title={saved.question}>{saved.question}</p>
            <p className="m-0 shrink-0 border-2 border-coral px-2 py-1 font-mono text-xs uppercase tracking-[0.08em] text-bone">Saved {saved.savedOn}</p>
          </div>
        ) : (
          <AskBox key={initialQuestion} initial={initialQuestion} compact label="Ask a question, or enter a bill, name or company" placeholder="Try: Who lobbied on the NO FAKES Act (S. 1367)?" onSubmit={onAsk} />
        )}
      </div>
    </header>
  );
}
