"use client";
// "Is this PAC <company>'s?": what each filing said, beside yes and no buttons (rule 3, decisions 016 and 059). Evidence, never
// a statement that the PAC is the company's. The buttons send a typed answer through `onAnswer`; the request path that saves it is
// the caller's (Task 8). Without a handler (a saved replay) or once answered, there are no buttons: the builder's answer line says
// where things stand.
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

export function PacQuestion({ p, onAnswer }: { p: CommitteeBoardProps; onAnswer?: OnPacAnswer }) {
  const q = p.pacQuestion;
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
  return (
    <section role="group" aria-label={q.question} className="flex flex-col gap-2 border-2 border-bone p-3 text-bone">
      <p className="m-0 text-[14px] font-semibold">{q.question}</p>
      <p className="m-0 text-[13px]"><b>{q.name}</b>{` (${q.committeeId})`}</p>
      <Sources q={q} />
      <p className={`m-0 ${NOTE}`}>{q.gradeText}</p>
      <p role="status" className="m-0 text-[13px] font-semibold">{q.answerText}</p>
      {q.answer === "waiting" && onAnswer ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BTN} onClick={() => send("yes")}>Yes</button>
          <button type="button" className={BTN} onClick={() => send("no")}>No</button>
        </div>
      ) : null}
      {error ? <p role="alert" className="m-0 text-[13px] font-semibold">{error}</p> : null}
    </section>
  );
}
