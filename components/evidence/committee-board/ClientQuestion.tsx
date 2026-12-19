"use client";
// "Which lobbying client records count as <company>?" (decision 067): the client records lda.gov's search returned under names like
// the company's, each by its lda.gov client id with the forms lda.gov holds for it, unticked. A person ticks the ones that are the
// company, or answers none of these; the answer goes back by id through `onAnswer` (never by name, rule 3). Without a handler (a
// saved copy) or once answered, there is no control: the builder's answer line says where things stand.
import { useId, useState } from "react";
import type { CommitteeBoardProps } from "@/lib/openui/committee-board-schema";
import { BTN } from "@/components/testing/style";

export type ClientAnswerEvent = { type: "committee_client_answer"; committeeCode: string; clients: number[] };
export type OnClientAnswer = (e: ClientAnswerEvent) => void | Promise<void>;

const OUTLINE = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";
const NONE_TICKED = "Tick at least one client record, or press None of these.";
const forms = (n: number) => `${n} ${n === 1 ? "form" : "forms"} on file (lda.gov)`;

export function ClientQuestion({ p, onAnswer }: { p: CommitteeBoardProps; onAnswer?: OnClientAnswer }) {
  const q = p.clientQuestion;
  const [ticked, setTicked] = useState<readonly number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  if (q === null) return null;
  if (q.answer !== null || !onAnswer) {
    return (
      <section aria-label={q.legend} className="border border-rule px-3 py-3 text-bone">
        <p className="m-0 text-[13px]"><b>{q.legend}</b>{` ${q.answerText}`}</p>
      </section>
    );
  }
  const send = (clients: number[]) => {
    const fail = (err: unknown) => setError(err instanceof Error && err.message.trim() !== "" ? err.message : "The answer could not be sent. Try again.");
    try {
      const r = onAnswer({ type: "committee_client_answer", committeeCode: p.committee.code, clients });
      if (r instanceof Promise) r.catch(fail);
    } catch (err) {
      fail(err);
    }
  };
  const toggle = (c: number) => setTicked((t) => (t.includes(c) ? t.filter((x) => x !== c) : [...t, c]));
  const none = ticked.length === 0;
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-2 border-bone p-3 text-bone">
      <legend className="px-1 text-[14px] font-semibold">{q.legend}</legend>
      <p className="m-0 text-[13px]">{q.question}</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {q.near.map((c) => (
          <li key={c.id}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 border-2 border-rule px-3 py-2 has-[:checked]:border-bone has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-coral">
              <input type="checkbox" checked={ticked.includes(c.id)} onChange={() => toggle(c.id)} aria-labelledby={`${id}-${c.id}-n`} aria-describedby={c.forms === null ? undefined : `${id}-${c.id}-f`} className="size-5 shrink-0 rounded-none accent-coral focus-visible:outline-none" />
              <span className="flex min-w-0 flex-col">
                <span id={`${id}-${c.id}-n`} className="font-mono text-sm font-bold break-words">{c.name}</span>
                {c.forms === null ? null : <span id={`${id}-${c.id}-f`} className="text-[13px] text-mute">{forms(c.forms)}</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {none ? <p id={`${id}-why`} className="m-0 text-[13px] font-semibold">{NONE_TICKED}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={none} aria-describedby={none ? `${id}-why` : undefined} className={`${BTN} ${OUTLINE} disabled:text-mute`} onClick={() => send([...ticked].sort((a, b) => a - b))}>Count the ticked records</button>
        <button type="button" className={`${BTN} ${OUTLINE}`} onClick={() => send([])}>None of these</button>
      </div>
      {error ? <p role="alert" className="m-0 text-[13px] font-semibold">{error}</p> : null}
    </fieldset>
  );
}
