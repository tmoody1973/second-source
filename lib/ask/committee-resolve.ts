// The committee board for a company not set up (Task 11, decision 066): the words, the event and the saved-log reads the request
// path needs between the resolver step (FEC's employer summary, the spellings for a person to tick) and the board built from
// exactly the ticked spellings. The log is the investigation's own (readLog checks its owner), and only the server writes it, so
// the list a pick is checked against is the one the server sent. Server-only.
import type { Db } from "@/lib/db/client";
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
