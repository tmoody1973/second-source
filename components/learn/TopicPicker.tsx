"use client";
// Task 32c: "Type any topic". The topic goes to /api/learn/topic, which finds real bills by their titles, or titles close to it
// in meaning (decision 052), from every loaded Congress (else bills of the current Congress by title or text); the person
// picks one under "Did you mean one of these?" and only then is anything taught. No model reads the topic or picks a bill.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { TopicAnswer, TopicBill } from "@/lib/learn/handler";
import type { LearnStory } from "@/lib/learn/types";
import { listWords } from "@/lib/learn/words";
import { LOADED_FROM } from "@/lib/bills/detect";

const OUTLINE = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";
const LINK = `text-coral underline underline-offset-4 ${OUTLINE}`;
const SMALL = "m-0 text-[13px] leading-relaxed text-mute";
const ordinal = (n: number): string => `${n}${[11, 12, 13].includes(n % 100) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;

/** The meaning search did not answer: what is shown is the word search alone, and nothing is said about what meaning would find. */
const UNAVAILABLE = "The search by meaning did not answer just now, so only the words in bill titles were checked.";

type State =
  | { kind: "start" }
  | { kind: "idle" }
  | { kind: "searching"; topic: string }
  | { kind: "found"; answer: TopicAnswer }
  | { kind: "loading"; bill: TopicBill; answer: TopicAnswer }
  | { kind: "failed"; message: string; answer?: TopicAnswer };

async function post<T>(url: string, body: unknown): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!res.ok || data === null) return { ok: false, message: data?.error ?? "Could not check. The server did not answer just now. Try again in a moment." };
    return { ok: true, data };
  } catch {
    return { ok: false, message: "Could not check. The connection failed. Try again in a moment." };
  }
}

function Answer({ answer, onPick, busy }: { answer: TopicAnswer; onPick: (b: TopicBill) => void; busy: string | null }) {
  if (answer.status === "could_not_check") {
    return <p role="status" className="m-0 text-[15px]">Could not check. {answer.source === "govinfo" ? "GovInfo's bill search" : "Congress.gov"} did not answer just now, so no bills are shown. Try again in a moment.</p>;
  }
  if (answer.status === "none") {
    const close = answer.meaning === "checked" ? ", no bill's titles are close to them in meaning," : ",";
    const titles = answer.titlesFrom !== undefined ? ` No bill title from the ${ordinal(answer.titlesFrom)} to the ${ordinal(answer.congress)} Congress holds them${close} and no` : " No";
    return (
      <>
        <p role="status" className="m-0 text-[15px]">No bills found.{titles} bill in the {ordinal(answer.congress)} Congress has all of these words in its title or text: {listWords(answer.words)}.</p>
        {answer.meaning === "unavailable" ? <p className={SMALL}>{UNAVAILABLE}</p> : null}
      </>
    );
  }
  const one = answer.congress; // null: bills from every loaded Congress, by title
  const across = one === null;
  return (
    <div className="flex flex-col gap-3">
      <h2 id="learn-candidates" className="m-0 font-display text-xl uppercase">Did you mean one of these?</h2>
      <p className={SMALL}>
        {one === null
          ? `Bills from the ${ordinal(LOADED_FROM)} Congress onward whose titles hold these words${answer.bills.some((b) => b.matched === "meaning") ? " or are close to them in meaning" : ""}: ${listWords(answer.words)}. Each bill belongs to its own Congress. Pick one to see who lobbied on it.`
          : `Bills of the ${ordinal(one)} Congress with all of these words in their title or text: ${listWords(answer.words)}. Pick one to see who lobbied on it.`}
        {answer.unread > 0 ? ` Congress.gov did not answer for ${answer.unread} more, so they are not shown.` : ""}
        {answer.meaning === "unavailable" ? ` ${UNAVAILABLE}` : ""}
      </p>
      <ul aria-labelledby="learn-candidates" className="m-0 grid list-none grid-cols-1 gap-3 p-0 lg:grid-cols-2">
        {answer.bills.map((b) => (
          <li key={b.id} className="flex flex-col gap-2 border-2 border-bone bg-panel p-4">
            <p className="m-0 font-mono text-xs font-bold uppercase tracking-[0.08em]">
              {b.label} · {ordinal(b.congress)} Congress · {b.matched === "near" ? "near match: a title spelled close to this, not the same" : b.matched === "meaning" ? "found by meaning: its titles are close to these, not matched word for word" : `found in its ${b.matched}`}
            </p>
            {b.law ? <p className="m-0 font-mono text-xs font-bold uppercase tracking-[0.08em] text-coral">Became law: {b.law}</p> : null}
            <h3 className="m-0 text-[15px] font-semibold leading-snug">{b.title}</h3>
            {b.latest ? <p className={SMALL}>Latest action, {b.latest}</p> : null}
            {b.sponsor ? <p className={SMALL}>Sponsor: {b.sponsor}</p> : null}
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => onPick(b)}
                className={`min-h-11 rounded-none border-2 border-bone bg-bone px-4 text-sm font-semibold uppercase tracking-[0.06em] text-on-light disabled:border-dim disabled:bg-panel disabled:text-mute ${OUTLINE}`}
              >
                {busy === b.id ? "Reading its forms" : across ? `Walk through ${b.label}, ${ordinal(b.congress)} Congress` : `Walk through ${b.label}`}
              </button>
              {/* "Show on the map" (spec 2026-12-19): the workspace draws this bill's map from its filings, with no model call. */}
              {/* WCAG 2.5.3: the visible words open the accessible name, whole. An aria-label, not a hidden span: Chrome puts a space
                  before a positioned span's text ("Show on the map , S. 1367"), which jsdom does not show (Task 5 real-browser check). */}
              <a
                href={`/?bill=${b.id}`}
                rel="nofollow"
                aria-label={`Show on the map, ${across ? `${b.label}, ${ordinal(b.congress)} Congress` : b.label}`}
                className={`inline-flex min-h-11 items-center rounded-none border-2 border-bone bg-panel px-4 text-sm font-semibold uppercase tracking-[0.06em] text-bone ${OUTLINE}`}
              >
                Show on the map
              </a>
              <a href={b.url} target="_blank" rel="noopener noreferrer" className={`${LINK} phone:inline-flex phone:min-h-11 phone:items-center text-[13px]`}>Read {b.label} ({ordinal(b.congress)}) on Congress.gov</a>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const noSubscribe = () => () => {};
/** The topic typed on the home screen, from /learn?topic=…; "" on the server and when there is none. */
const useTopicParam = (): string =>
  useSyncExternalStore(noSubscribe, () => new URLSearchParams(window.location.search).get("topic")?.trim().slice(0, 120) ?? "", () => "");

/** A topic typed on the home screen arrives as /learn?topic=… and is searched once on arrival. `showing`: the bill on screen now. */
/** `onChoosing`: told whether a topic's answer is on screen, so the page hides the story it would otherwise seem to answer. */
export function TopicPicker({ onStory, showing, onChoosing }: { onStory: (story: LearnStory, label: string) => void; showing: string; onChoosing?: (choosing: boolean) => void }) {
  const param = useTopicParam();
  const [state, setState] = useState<State>({ kind: "start" });
  const [typed, setTyped] = useState<string | null>(null);
  const topic = typed ?? param;

  const search = useCallback(async (t: string) => {
    if (t.trim().length < 2) return;
    setState({ kind: "searching", topic: t });
    const r = await post<TopicAnswer>("/api/learn/topic", { topic: t });
    setState(r.ok ? { kind: "found", answer: r.data } : { kind: "failed", message: r.message });
  }, []);

  // The home screen's topic is searched once on arrival; until it answers, the screen says it is looking (`start`).
  useEffect(() => {
    if (param.length < 2) return;
    let live = true;
    void post<TopicAnswer>("/api/learn/topic", { topic: param }).then((r) => {
      if (live) setState((s) => (s.kind === "start" ? (r.ok ? { kind: "found", answer: r.data } : { kind: "failed", message: r.message }) : s));
    });
    return () => {
      live = false;
    };
  }, [param]);
  const view: State = state.kind === "start" ? (param.length >= 2 ? { kind: "searching", topic: param } : { kind: "idle" }) : state;

  const pick = async (b: TopicBill, answer: TopicAnswer) => {
    setState({ kind: "loading", bill: b, answer });
    const r = await post<{ story: LearnStory }>("/api/learn/bill", { bill: b.id });
    if (!r.ok) return setState({ kind: "failed", message: r.message, answer });
    setState({ kind: "idle" });
    onStory(r.data.story, b.label);
  };

  const answer = view.kind === "found" || view.kind === "loading" || view.kind === "failed" ? view.answer : undefined;
  const choosing = view.kind === "searching" || answer !== undefined;
  useEffect(() => onChoosing?.(choosing), [choosing, onChoosing]);
  return (
    <section aria-label="Pick any topic" className="flex flex-col gap-4 border-b border-rule px-6 py-5 lg:px-12">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void search(topic);
        }}
        className="flex flex-col gap-2"
      >
        <label htmlFor="learn-topic" className="font-mono text-xs font-bold uppercase tracking-[0.08em] text-bone">Or type any topic</label>
        <div className="flex flex-wrap gap-3">
          <input
            id="learn-topic"
            name="topic"
            type="search"
            value={topic}
            maxLength={120}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="insulin prices"
            aria-describedby="learn-topic-note"
            className={`min-h-11 min-w-0 flex-1 rounded-none border-2 border-bone bg-ground px-3 [&::-webkit-search-cancel-button]:appearance-none text-[15px] max-md:text-base text-bone placeholder:text-mute ${OUTLINE}`}
          />
          <button type="submit" disabled={view.kind === "searching" || view.kind === "loading"} className={`min-h-11 rounded-none border-2 border-bone bg-panel px-5 text-sm font-semibold uppercase tracking-[0.06em] text-bone disabled:text-mute ${OUTLINE}`}>
            Find bills
          </button>
        </div>
        <p id="learn-topic-note" className={SMALL}>Showing {showing}. A topic finds real bills by their titles, from the {ordinal(LOADED_FROM)} Congress on; nothing changes until you pick one.</p>
      </form>
      <div aria-live="polite" className="flex flex-col gap-3">
        {view.kind === "searching" ? <p role="status" className="m-0 text-[15px]">Looking for bills about {view.topic}.</p> : null}
        {view.kind === "loading" ? <p role="status" className="m-0 text-[15px]">Reading every lobbying form that names {view.bill.label}. This can take up to a minute.</p> : null}
        {view.kind === "failed" ? <p role="alert" className="m-0 text-[15px]">{view.message}</p> : null}
      </div>
      {answer ? <Answer answer={answer} onPick={(b) => void pick(b, answer)} busy={view.kind === "loading" ? view.bill.id : null} /> : null}
      {choosing && view.kind !== "loading" ? (
        <button type="button" onClick={() => setState({ kind: "idle" })} className={`min-h-11 self-start text-[13px] ${LINK}`}>
          Back to the walkthrough of {showing}
        </button>
      ) : null}
    </section>
  );
}
