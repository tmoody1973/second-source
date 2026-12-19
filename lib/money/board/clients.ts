// The lobbying client question for a company resolved by its spellings (decision 067): lda.gov's client search is by substring, so
// it returns client records named like the company ("ANTHROPIC, PBC" for a typed "Anthropic") that the name rule does not count.
// The board lists them for a person to confirm by lda.gov client id (rule 3: never by name alone); until someone answers, a
// lobbyists cell with nothing counted says "not counted", never "no records found" (rule 5). Records only (rule 4). Pure.
import type { CommitteeMoney } from "@/lib/money/committee-money";
import type { BoardRow, ClientQuestionProps } from "@/lib/openui/committee-board-schema";
import { listWords } from "@/lib/learn/words";
import { pick } from "./words";

/** The person's answer, by lda.gov client id with the name the server listed; null until answered, [] for none of these. */
export type ClientAnswer = readonly { id: number; name: string }[] | null;

const s = (n: number) => (n === 1 ? "" : "s");

function answerText(co: string, answer: ClientAnswer, plain: boolean): string {
  if (answer === null) return pick([`Not answered yet: the lobbyists on these client records' forms are not counted.`, `Not answered yet, so these clients' lobbyists are not counted.`], plain);
  if (answer.length === 0) return pick([`A person answered that none of these client records is ${co}, so their lobbyists are not counted.`, `A person said none of these clients is ${co}, so their lobbyists are not counted.`], plain);
  const names = listWords(answer.map((c) => c.name));
  return pick([`A person confirmed ${names} as ${co}: lobbyists named on those client records' forms are counted.`, `A person ticked ${names} as ${co}, so lobbyists on those clients' forms are counted.`], plain);
}

/** The question, or null when there is nothing to ask: no near client and no confirmed one. The confirmed stay listed, ticked. */
export function clientQuestion(money: CommitteeMoney, co: string, answer: ClientAnswer, plain: boolean): ClientQuestionProps | null {
  const near = [...(answer ?? []).map((c) => ({ id: c.id, name: c.name, forms: null })), ...money.nearClients.map((c) => ({ id: c.id, name: c.name, forms: c.forms ?? null }))];
  const list = [...new Map(near.map((c) => [c.id, c])).values()].sort((a, b) => a.id - b.id);
  if (list.length === 0) return null;
  return {
    legend: `Which lobbying client records count as ${co}?`,
    question: pick([
      `lda.gov lists lobbying forms for these client records, whose names are like ${co} but are not ${co} as typed. Their lobbyists are counted only if a person ticks them; each is one lda.gov client record.`,
      `Lobbying records list these clients, whose names are close to ${co} but not the same. Their lobbyists are counted only if a person ticks them.`,
    ], plain),
    near: list,
    answer: answer === null ? null : answer.map((c) => c.id),
    answerText: answerText(co, answer, plain),
    savedText: pick([`The person who saved this had not answered, so the lobbyists on these client records' forms are not counted.`, `The person who saved this had not answered, so these clients' lobbyists are not counted.`], plain),
  };
}

/** The not_counted cell's words, naming how many client records are not counted. `n` null: a board with no near client never
 *  draws that cell, so its label stays the schema's own words. `asked` false: a company set up, whose client names a person
 *  supplied (decision 055), so there is no question to answer and no "as typed" (final review Important 4). */
export const notCountedLabel = (co: string, n: number | null, plain: boolean, asked = true): string =>
  n === null ? "Not counted: client records named like this company are not confirmed"
  : !asked ? pick([`Not counted: lda.gov lists ${n} client record${s(n)} with a name like ${co} that ${n === 1 ? "is" : "are"} not one of its confirmed client names`, `Not counted: lobbying records list ${n} client${s(n)} with a name close to ${co} that ${n === 1 ? "is" : "are"} not counted as ${co}`], plain)
  : pick([`Not counted: lda.gov lists ${n} client record${s(n)} with a name like ${co}, and none is ${co} as typed`, `Not counted: lobbying records list ${n} client${s(n)} with a name close to ${co}, not ${co} itself`], plain);

/** A lobbyists cell that would say "no records found" says not counted instead (rule 5): near clients wait for an answer
 *  (decision 067), or, for a company set up, sit outside its confirmed client names with their lobbyists never read. */
export function withNotCounted(rows: BoardRow[], q: ClientQuestionProps | null, unconfirmedNear = false): BoardRow[] {
  if (!unconfirmedNear && (q === null || q.answer !== null)) return rows;
  return rows.map((r) => (r.lobbyists.kind === "none" && !r.lobbyists.partial ? { ...r, lobbyists: { kind: "not_counted" as const } } : r));
}

/** A saved copy's footer line naming the spellings the board was built from (decision 066), in words for a reader who did not pick. */
export const spellingsLine = (spellings: readonly string[], plain: boolean): string =>
  pick([
    `Built from the employer spellings the person who saved this ticked: ${listWords(spellings)}. Any other spelling FEC listed was not counted.`,
    `Only the employer spellings the person who saved this ticked are counted: ${listWords(spellings)}. Any other spelling FEC listed was not counted.`,
  ], plain);
