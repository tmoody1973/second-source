// "Is this PAC <company>'s?": what each of two filings said, beside the yes and no buttons (decision 059). Evidence, never a
// statement that the PAC is the company's; an unread source is named, never shown as "does not name it" (rule 5). Pure.
import type { PacEvidence } from "@/lib/money/pac-evidence";
import type { PacQuestionProps } from "@/lib/openui/committee-board-schema";
import type { PacAnswer } from "./cells";
import { pick } from "./words";

type Source = PacQuestionProps["sources"][number];

function fecSource(e: PacEvidence, plain: boolean): Source {
  if (e.fec.status === "could_not_check") return { source: "fec", says: "could_not_read", text: "Could not read FEC's record.", refs: [] };
  if (e.fec.mentionsCompany && e.committee.affiliatedCommitteeName) {
    const text = pick([`FEC lists this committee as affiliated with ${e.committee.affiliatedCommitteeName} (FEC committee record).`, `FEC's record says this committee is affiliated with ${e.committee.affiliatedCommitteeName}.`], plain);
    return { source: "fec", says: "names_it", text, refs: [] };
  }
  return { source: "fec", says: "does_not_name_it", text: pick(["FEC's record for this committee does not name the company as its affiliated committee.", "FEC's record does not name the company."], plain), refs: [] };
}

function ld203Source(e: PacEvidence, plain: boolean): Source {
  if (e.ld203.status === "could_not_check") return { source: "ld203", says: "could_not_read", text: "Could not read the company's lobbying contribution reports.", refs: [] };
  if (e.listedOnCompanyLd203.length > 0) {
    const listed = [...new Set(e.listedOnCompanyLd203.map((l) => `'${l.listedAs}'`))].join(", ");
    const text = pick([`The company's own lobbying contribution report lists ${listed}.`, `The company's own lobbying report lists ${listed}.`], plain);
    return { source: "ld203", says: "names_it", text, refs: e.listedOnCompanyLd203.map((l) => ({ ref: `lda:${l.filingUuid}` as const, url: l.url })) };
  }
  const n = e.ld203.reportsRead;
  return { source: "ld203", says: "does_not_name_it", text: pick([`The company's own lobbying contribution reports (${n} read) do not list a PAC by this name.`, "The company's own lobbying reports do not list it."], plain), refs: [] };
}

const GRADE: Record<PacEvidence["grade"], readonly [string, string]> = {
  two_sources: ["Two filings name this committee for the company.", "Two separate filings name this committee for the company."],
  one_source: ["One filing names this committee for the company.", "One filing names this committee for the company."],
  name_only: [
    "Neither FEC's record nor the company's own lobbying contribution reports name this committee for the company. Only its own name resembles the company's.",
    "No filing names this committee for the company. Only its name looks like the company's.",
  ],
  not_graded: ["Not graded: a source could not be read, and the other does not name this committee.", "Not graded: one record could not be read, and the other does not name it."],
};

export function pacQuestion(e: PacEvidence, company: string, answer: PacAnswer, plain: boolean): PacQuestionProps {
  const answerText = answer === null ? "Waiting for you to confirm the PAC."
    : answer ? "A person answered yes." : pick(["A person answered no, so the PAC column shows nothing from this PAC.", "You answered no, so nothing from this PAC is shown."], plain);
  return {
    committeeId: e.committee.id,
    name: e.committee.name,
    affiliatedCommitteeName: e.committee.affiliatedCommitteeName,
    grade: e.grade,
    gradeText: pick(GRADE[e.grade], plain),
    sources: [fecSource(e, plain), ld203Source(e, plain)],
    question: `Is this PAC ${company}'s?`,
    answer: answer === null ? "waiting" : answer ? "yes" : "no",
    answerText,
  };
}
