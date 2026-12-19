// The committee board for a company not set up (Task 11, decision 066): the words, the event and the saved-log reads the request
// path needs between the resolver step (FEC's employer summary, the spellings for a person to tick) and the board built from
// exactly the ticked spellings. The log is the investigation's own (readLog checks its owner), and only the server writes it, so
// the list a pick is checked against is the one the server sent. Server-only.
import type { Db } from "@/lib/db/client";
import type { ClientAnswer } from "@/lib/money/board/clients";
import type { CommitteeBoardProps } from "@/lib/openui/committee-board-schema";
import { readCommitteeBoard } from "@/lib/share/saved-board";
import type { Spellings } from "@/lib/money/resolver";
import { tickedByDefault } from "@/lib/money/resolver";
import { readLog } from "@/lib/share/log";
import type { EmployerChoice, StreamEvent } from "@/lib/stream/events";

export type EmployersEvent = Extract<StreamEvent, { type: "committee_employers" }>;

const EXAMPLE = JSON.stringify("Which Senate Banking members appear in Anthropic's money records?");
/** A committee not on the roster, or not a Senate one: said plainly (Review Focus 6). Any company can be asked about. */
export const NO_COMMITTEE = `I do not have records set up for that committee. Committee boards are set up for a Senate committee asked by its full name (for example, Senate Committee on Finance) or "Senate Banking", and any company.`;
/** A company phrase that cannot be a name: never guessed. */
export const UNCLEAR = `I could not read a company name in that question. Ask, for example: ${EXAMPLE}`;
/** A pick with no list in this investigation to check it against (none sent yet, or a hand-built request). */
export const NO_LIST = "There is no list of employer spellings in this investigation to pick from. Ask the question again to see the list.";
/** A pick holding a spelling the server did not list for this company. */
export const NOT_LISTED = "One or more spellings sent are not on the list FEC gave for this company. Pick the spellings from the list.";
/** A pick sent with a question about another company than the one the list was made for. */
export const otherCompany = (listed: string, asked: string): string =>
  `These spellings were listed for ${listed}, not ${asked}. Ask the question about ${asked} again to see its own list.`;
/** A press on the committee box before any pick. */
export const PICK_FIRST = "Pick the employer spellings that count for this company first: the board is built only from spellings a person ticks.";

/** What the picker shows for what the resolver found: each spelling with FEC's count and whether it starts ticked. */
export function choiceOf(company: string, found: Spellings, cycle: number): EmployerChoice {
  if (found.status === "could_not_check") return { status: "could_not_check" };
  if (found.status === "none") return { status: "none", cycle };
  return { status: "found", cycle, partial: found.partial, spellings: found.spellings.map((s) => ({ ...s, ticked: tickedByDefault(company, s.spelling) })) };
}

/** The same list with the person's ticks: what a board built from `confirmed` sends, so a reload shows the picker as ticked. */
export function pickedEvent(listed: EmployersEvent, confirmed: readonly string[]): EmployersEvent {
  const found = listed.found.status === "found" ? { ...listed.found, spellings: listed.found.spellings.map((s) => ({ ...s, ticked: confirmed.includes(s.spelling) })) } : listed.found;
  return { ...listed, found, confirmed: [...confirmed] };
}

async function employerEvents(db: Db, owner: string, investigationId: string, committeeCode: string): Promise<EmployersEvent[]> {
  const log = await readLog(db, owner, investigationId);
  return (log?.segments ?? []).flatMap((s) => s.events).filter((e): e is EmployersEvent => e.type === "committee_employers" && e.committeeCode === committeeCode);
}

/** The newest list of spellings the server sent in this investigation for this committee, or null when none was found. */
export async function listedEmployers(db: Db, owner: string, investigationId: string, committeeCode: string): Promise<EmployersEvent | null> {
  return (await employerEvents(db, owner, investigationId, committeeCode)).findLast((e) => e.found.status === "found") ?? null;
}

/** The newest board built from a person's pick in this investigation for this committee, or null before any pick. */
export async function pickedEmployers(db: Db, owner: string, investigationId: string, committeeCode: string): Promise<(EmployersEvent & { confirmed: readonly string[] }) | null> {
  const e = (await employerEvents(db, owner, investigationId, committeeCode)).findLast((x) => x.confirmed !== null);
  return e && e.confirmed !== null ? { ...e, confirmed: e.confirmed } : null;
}

/** Decision 067: at most this many client records in one answer (a board lists the few lda.gov's search returned). */
export const MAX_CLIENTS = 25;
export const TOO_MANY_CLIENTS = `Tick at most ${MAX_CLIENTS} client records.`;
/** A client answer with no client question on a board in this investigation to check it against. */
export const NO_CLIENT_LIST = "There is no list of lobbying client records on a board in this investigation to answer. Press the committee box to see the board.";
/** A client id the server did not list on this investigation's board. */
export const NOT_LISTED_CLIENT = "One or more client records sent are not on the list of client records the board showed. Tick them on the board.";

/** Every board the app wrote for this committee and company in this investigation's own log (owner-scoped), oldest first: a
 *  hand-built question about another company in the same investigation never takes this company's answer. */
async function boards(db: Db, owner: string, investigationId: string, committeeCode: string, company: string): Promise<CommitteeBoardProps[]> {
  const co = company.trim().toLowerCase();
  const log = await readLog(db, owner, investigationId);
  return (log?.segments ?? []).flatMap((s) => s.events).flatMap((e) => {
    if (e.type !== "statements" || e.by !== "app" || !e.text.startsWith("committee_board = CommitteeBoard(")) return [];
    const b = readCommitteeBoard(e.text);
    return b && b.committee.code === committeeCode && b.company.label.trim().toLowerCase() === co ? [b] : [];
  });
}

/** The client answer this request builds with (decision 067): the first answer saved on a board in this log wins (as Task 8's PAC
 *  answer); else the ids sent, each checked against the newest board's own list; else not answered. A string is a plain refusal. */
export async function clientChoice(db: Db, owner: string, investigationId: string, scope: { committeeCode: string; company: string }, sent: readonly number[] | undefined): Promise<ClientAnswer | string> {
  const all = await boards(db, owner, investigationId, scope.committeeCode, scope.company);
  const saved = all.find((b) => b.clientQuestion?.answer != null)?.clientQuestion;
  if (saved?.answer) return saved.near.filter((c) => saved.answer?.includes(c.id)).map(({ id, name }) => ({ id, name }));
  if (sent === undefined) return null;
  if (sent.length > MAX_CLIENTS) return TOO_MANY_CLIENTS;
  const listed = all.at(-1)?.clientQuestion;
  if (!listed) return NO_CLIENT_LIST;
  const ids = [...new Set(sent)];
  if (ids.some((id) => !listed.near.some((c) => c.id === id))) return NOT_LISTED_CLIENT;
  return listed.near.filter((c) => ids.includes(c.id)).map(({ id, name }) => ({ id, name }));
}
