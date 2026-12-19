"use client";
// "Did you mean one of these?" for the ask box: a question that names an act or a topic instead of a bill number shows the real
// bills whose titles hold it, or are close to it in meaning (lib/bills/search.ts, decision 052), from every loaded Congress,
// before any model answer. Nothing is picked for the person, even an exact match of an enacted law: they pick, or ask the
// question as typed, or cancel.
import { useEffect, useRef } from "react";
import type { BillCandidate, BillMatch, BillSearch } from "@/lib/bills/search";
import { LOADED_FROM } from "@/lib/bills/detect";
import { dateWords, listWords } from "@/lib/learn/words";
import { ordinal, yearsOf } from "@/lib/sources/lda";
import { SHEET_PEEK_CSS } from "@/lib/workspace/sheet-snap";

export type ActPick =
  | { kind: "searching"; question: string; phrase: string }
  | { kind: "found"; question: string; phrase: string; result: BillSearch }
  | { kind: "failed"; question: string; phrase: string; message: string };

const OUTLINE = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";
const SMALL = "m-0 text-[13px] leading-relaxed text-mute";
const PRIMARY = `min-h-11 rounded-none border-2 border-bone bg-bone px-4 text-sm font-semibold uppercase tracking-[0.06em] text-on-light ${OUTLINE}`;
const SECONDARY = `min-h-11 rounded-none border-2 border-bone bg-panel px-4 text-sm font-semibold uppercase tracking-[0.06em] text-bone ${OUTLINE}`;

/** How the title matched, in each wording. "near" never reads as a match (rule 3). */
const MATCH: Record<Exclude<BillMatch, "word_forms">, { plain: string; official: string }> = {
  exact: { plain: "Has a title with this name", official: "Exact title match" },
  all_words: { plain: "Every word you typed is in one of its titles", official: "All words in a title" },
  spread: { plain: "Every word you typed is in its titles, though not all in one", official: "All words, across its titles" },
  some_words: { plain: "Some of the words you typed are in its titles", official: "Some words in its titles" },
  near: { plain: "Near match: a title is spelled close to what you typed, not the same", official: "Near match (similar spelling), not a title match" },
  meaning: { plain: "Found by meaning: its titles are close to what you typed, not matched word for word", official: "Meaning match (title embedding), not a title word match" },
};

/** The match, said plainly: a word held only in another form names the form ("CHIP", another form of "chips"; Job C). */
function matchWords(c: BillCandidate, plain: boolean): string {
  const forms = c.forms ?? [];
  const named = forms.map((f) => (plain ? `“${f.found}”, another form of “${f.typed}”,` : `“${f.found}” for “${f.typed}”`)).join(plain ? " and " : ", ");
  if (c.match === "word_forms") return plain ? `Matched ${named} in one of its titles` : `Another word form in a title (${named})`;
  const head = plain ? MATCH[c.match].plain : MATCH[c.match].official;
  return forms.length > 0 ? `${head}; ${plain ? `matched ${named.replace(/,$/, "")}` : `other forms: ${named}`}` : head;
}

/** The meaning search did not answer: the list is the word search alone, and nothing is said about what meaning would find. */
const UNAVAILABLE = "The search by meaning did not answer just now, so only the words in bill titles were checked.";

const congressWords = (c: number) => `${ordinal(c)} Congress (${yearsOf(c).join(" to ")})`;

function Candidate({ c, plain, labels, onPick }: { c: BillCandidate; plain: boolean; labels: ReadonlyMap<string, string>; onPick: (c: BillCandidate) => void }) {
  const related = c.related.map((id) => labels.get(id)).filter((x): x is string => x !== undefined);
  return (
    <li className="flex flex-col gap-2 border-2 border-bone bg-panel p-4">
      <p className="m-0 font-mono text-xs font-bold uppercase tracking-[0.08em]">
        {c.label} · {congressWords(c.congress)}
      </p>
      {c.law ? <p className="m-0 font-mono text-xs font-bold uppercase tracking-[0.08em] text-coral">{plain ? `Became law: ${c.law}` : c.law}</p> : null}
      <h3 className="m-0 text-[15px] font-semibold leading-snug">{c.title}</h3>
      <p className={SMALL}>{matchWords(c, plain)}{c.matchedTitle ? `: ${c.matchedTitle}` : "."}</p>
      {c.latest ? <p className={SMALL}>Latest action, {c.latest.date ? `${dateWords(c.latest.date)}: ` : ""}{c.latest.text}</p> : null}
      {c.sponsor ? <p className={SMALL}>Sponsor: {c.sponsor}</p> : null}
      {related.length > 0 ? <p className={SMALL}>Congress.gov lists it as related to {listWords(related)}. They are separate bills.</p> : null}
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" onClick={() => onPick(c)} className={PRIMARY}>
          Who lobbied on {c.label}, {ordinal(c.congress)} Congress
        </button>
        <a href={c.url} target="_blank" rel="noopener noreferrer" className={`phone:inline-flex phone:min-h-11 phone:items-center text-[13px] text-coral underline underline-offset-4 ${OUTLINE}`}>
          Read {c.label} ({ordinal(c.congress)}) on Congress.gov
        </a>
      </div>
    </li>
  );
}

/** `clearSheet`: a phone after a question, where the bottom sheet peeks over the map area's foot (phone plan Task 4). */
type Props = { clearSheet?: boolean; pick: ActPick; plain: boolean; current: number; onPick: (c: BillCandidate) => void; onAsIs: () => void; onCancel: () => void; onRetry: () => void };

export function ActPicker({ clearSheet = false, pick, plain, current, onPick, onAsIs, onCancel, onRetry }: Props) {
  const headRef = useRef<HTMLHeadingElement>(null);
  // Keyboard and screen-reader users land on the answer once it is in.
  useEffect(() => {
    if (pick.kind !== "searching") headRef.current?.focus();
  }, [pick.kind]);
  const span = `the ${ordinal(LOADED_FROM)} to the ${ordinal(current)} Congress`;
  const result = pick.kind === "found" ? pick.result : null;
  const labels = new Map(result?.status === "ok" ? result.bills.map((b) => [b.id, `${b.label} (${ordinal(b.congress)} Congress)`]) : []);

  return (
    <section
      aria-label="Pick a bill"
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
      className="absolute inset-0 z-10 overflow-y-auto bg-ground pt-6 pr-[max(1.5rem,env(safe-area-inset-right))] pb-6 pl-[max(1.5rem,env(safe-area-inset-left))]"
      style={clearSheet ? { paddingBottom: `calc(1.5rem + ${SHEET_PEEK_CSS})` } : undefined}
    >
      <div className="mx-auto flex max-w-[880px] flex-col gap-4">
        <p className="m-0 text-[13px] text-mute">You asked: {pick.question}</p>
        {pick.kind === "searching" ? (
          <p role="status" className="m-0 text-[15px]">Looking for bills whose titles hold “{pick.phrase}” or are close to it in meaning, from {span}.</p>
        ) : null}
        {pick.kind === "failed" ? (
          <>
            <h2 ref={headRef} tabIndex={-1} className={`m-0 font-display text-2xl uppercase ${OUTLINE}`}>Could not check</h2>
            <p role="alert" className="m-0 text-[15px]">{pick.message}</p>
          </>
        ) : null}
        {result?.status === "none" ? (
          <>
            <h2 ref={headRef} tabIndex={-1} className={`m-0 font-display text-2xl uppercase ${OUTLINE}`}>No bills found</h2>
            <p role="status" className="m-0 text-[15px]">
              No bill title from {span} holds {result.missing.length > 0 ? listWords(result.missing.map((w) => `“${w}”`)) : `“${pick.phrase}”`}
              {result.meaning === "checked" ? ", and no bill’s titles are close to it in meaning" : ""}. Nothing is drawn.
            </p>
            {result.meaning === "unavailable" ? <p className={SMALL}>{UNAVAILABLE}</p> : null}
          </>
        ) : null}
        {result?.status === "ok" ? (
          <>
            <h2 ref={headRef} tabIndex={-1} id="act-candidates" className={`m-0 font-display text-2xl uppercase ${OUTLINE}`}>Did you mean one of these?</h2>
            <p className={SMALL}>
              Real bills whose titles hold “{pick.phrase}”{result.bills.some((b) => b.match === "meaning") ? " or are close to it in meaning" : ""}, from {span}, as
              Congress.gov records them. Bill numbers start over every Congress, so each one is a different bill. Pick one to see who lobbied on it in its own
              Congress.
            </p>
            {result.meaning === "unavailable" ? <p className={SMALL}>{UNAVAILABLE}</p> : null}
            <ul aria-labelledby="act-candidates" className="m-0 grid list-none grid-cols-1 gap-3 p-0 xl:grid-cols-2">
              {result.bills.map((c) => <Candidate key={c.id} c={c} plain={plain} labels={labels} onPick={onPick} />)}
            </ul>
          </>
        ) : null}
        <div className="flex flex-wrap gap-3 border-t border-rule pt-4">
          {pick.kind === "failed" ? <button type="button" onClick={onRetry} className={SECONDARY}>Try again</button> : null}
          <button type="button" onClick={onAsIs} className={SECONDARY}>Ask the question as typed</button>
          <button type="button" onClick={onCancel} className={SECONDARY}>Cancel</button>
        </div>
      </div>
    </section>
  );
}
