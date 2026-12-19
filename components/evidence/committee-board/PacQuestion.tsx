"use client";
// "Is this PAC <company>'s?": what each filing said, beside yes and no buttons (rule 3, decisions 016 and 059). Evidence, never
// a statement that the PAC is the company's. The buttons send a typed answer through `onAnswer`; the request path that saves it is
// the caller's (Task 8). Without a handler (a saved replay) or once answered, there are no buttons: the builder's answer line says
// where things stand; once answered, the question folds to one closed line with the evidence inside.
import { useState } from "react";
import type { CommitteeBoardProps, PacQuestionProps } from "@/lib/openui/committee-board-schema";
import { BTN } from "@/components/testing/style";
import { SourceChip } from "../SourceChip";
import { NOTE } from "../style";

export type PacAnswerEvent = {
  type: "committee_pac_answer";
  committeeCode: string;
  companySlug: string;
  pacCommitteeId: string;
  answer: "yes" | "no";
};
export type OnPacAnswer = (e: PacAnswerEvent) => void | Promise<void>;

function Sources({ q }: { q: PacQuestionProps }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {q.sources.map((s) => (
        <li key={s.source} className="text-[13px] leading-[19px] text-bone">
          {s.text}
          {s.refs.length > 0 ? (
            <span className="ml-2 inline-flex flex-wrap gap-x-3">{s.refs.map((r) => <SourceChip key={r.ref} sourceRef={r.ref} label={r.ref} />)}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** What each filing said and how far that goes: beside the question, never stated as a fact. */
function Evidence({ q }: { q: PacQuestionProps }) {
  return (
    <>
      <p className="m-0 text-[13px]"><b>{q.name}</b>{` (${q.committeeId})`}</p>
      <Sources q={q} />
      <p className={`m-0 ${NOTE}`}>{q.gradeText}</p>
    </>
  );
}

/** No question when the company has no PAC set up (decision 066): the PAC cells say so. */
export function PacQuestion({ p, onAnswer }: { p: CommitteeBoardProps; onAnswer?: OnPacAnswer }) {
  return p.pacQuestion === null ? null : <Question p={p} q={p.pacQuestion} onAnswer={onAnswer} />;
}

function Question({ p, q, onAnswer }: { p: CommitteeBoardProps; q: NonNullable<CommitteeBoardProps["pacQuestion"]>; onAnswer?: OnPacAnswer }) {
  const [error, setError] = useState<string | null>(null);
  const send = (answer: PacAnswerEvent["answer"]) => {
    setError(null);
    const e: PacAnswerEvent = { type: "committee_pac_answer", committeeCode: p.committee.code, companySlug: p.company.slug, pacCommitteeId: q.committeeId, answer };
    const fail = (err: unknown) => setError(err instanceof Error && err.message.trim() !== "" ? err.message : "Your answer could not be saved. Try again.");
    try {
      const r = onAnswer?.(e);
      if (r instanceof Promise) r.catch(fail);
    } catch (err) {
      fail(err);
    }
  };
  if (q.answer !== "waiting") {
    // Answered: the question and the answer on the closed line; the evidence stays one press away.
    return (
      <details className="border border-rule px-3 text-bone">
        <summary className="min-h-11 cursor-pointer py-3 text-[13px]"><b>{q.question}</b>{` ${q.answerText}`}</summary>
        <div className="flex flex-col gap-2 pb-3"><Evidence q={q} /></div>
      </details>
    );
  }
  return (
    <section role="group" aria-label={q.question} className="flex flex-col gap-2 border-2 border-bone p-3 text-bone">
      <p className="m-0 text-[14px] font-semibold">{q.question}</p>
      <Evidence q={q} />
      <p role="status" className="m-0 text-[13px] font-semibold">{q.answerText}</p>
      {onAnswer ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BTN} onClick={() => send("yes")}>Yes</button>
          <button type="button" className={BTN} onClick={() => send("no")}>No</button>
        </div>
      ) : null}
      {error ? <p role="alert" className="m-0 text-[13px] font-semibold">{error}</p> : null}
    </section>
  );
}
