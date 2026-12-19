// The committee board's props (one Senate committee's seats against one company's money records). Every value is written by the
// server from records already read (lib/money/board); the component is never offered to the model. Three columns, never added:
// no field here sums one channel with another, and a channel that could not be read has no amount (rule 5). Records and dates
// only (rule 4): the text says what a filing shows, never why.
// Every nullable field carries `.default(null)`: OpenUI Lang 1.3.0 reads a null in a required key as an error unless the key's
// schema has a default, and the renderer drops nulls before parsing; with the default, a null written by the server reads back null.
import { z } from "zod";
import { recordRef } from "./evidence-schema";

const usd = z.number();
const count = z.number().int().min(0);
const bioguideId = z.string().regex(/^[A-Z]\d{6}$/);
const partial = z.literal(true).optional();

/** One counted row: its record, its own filing address as the record carries it (FEC image or lda.gov form), never built. */
export const boardSourceRow = z.object({
  ref: recordRef,
  url: z.string().url(),
  amountUsd: usd,
  date: z.string().nullable().default(null),
  /** What the row is, from the record: the receiving committee as filed, or the lobbyist and the payee on the form. */
  label: z.string(),
});

const figureFields = {
  kind: z.literal("figure"),
  /** The channel's own sum of `sourceRefs`, nothing else. */
  amountUsd: usd,
  rowCount: count,
  sourceRefs: z.array(boardSourceRow),
  /** Rows of this channel with no filing link: listed in details, in neither the amount nor the count. */
  unlinkedRows: count,
  partial,
};
const figure = z.object(figureFields);
/** The source answered and nothing was found; `partial`: the read was cut short, so this is not "no records found". */
const none = z.object({ kind: z.literal("none"), partial });
/** The source did not answer or could not be asked: no amount. `reason`: the data layer's code or words; `note`: for the screen. */
const couldNotCheck = z.object({ kind: z.literal("could_not_check"), reason: z.string(), note: z.string() });

/** A lobbyists cell with nothing counted while lda.gov holds forms for client records named like the company that no person has
 *  confirmed (decision 067): not "no records found" (rule 5); the board's client question says which records. */
const notCounted = z.object({ kind: z.literal("not_counted") });

export const boardCell = z.discriminatedUnion("kind", [figure, none, couldNotCheck]);
/** The lobbyists column: a board cell, or not counted (decision 067). */
export const lobbyistsCell = z.discriminatedUnion("kind", [figure, none, couldNotCheck, notCounted]);
/** One member's line in the PAC cross-check: a sum with no rows of its own (the rows are the receiving committees'). */
const crossCheckResult = z.discriminatedUnion("kind", [z.object({ kind: z.literal("figure"), amountUsd: usd, partial }), none, couldNotCheck]);

export const pacRecipient = z.object({
  committeeId: z.string(),
  /** The receiving committee's own name as FEC files it. */
  name: z.string(),
  /** FEC files the member as this committee's sponsor (a leadership PAC), not as its candidate (decision 057). */
  sponsoredByMember: z.boolean(),
});
export const pacCell = z.discriminatedUnion("kind", [
  z.object({ ...figureFields, recipients: z.array(pacRecipient) }),
  none,
  couldNotCheck,
  /** No person has answered the PAC question yet. */
  z.object({ kind: z.literal("waiting_for_confirmation") }),
  /** A person answered no: nothing from this PAC is shown, including what was read before the answer. */
  z.object({ kind: z.literal("not_confirmed") }),
  /** The company has no PAC set up (a company resolved by its employer spellings, decision 066): none is looked for. */
  z.object({ kind: z.literal("no_pac") }),
]);

export const boardRow = z.object({
  bioguideId,
  name: z.string(),
  party: z.string().nullable().default(null),
  state: z.string().nullable().default(null),
  /** The roster's title on this committee ("Chairman"), if any. */
  title: z.string().nullable().default(null),
  employees: boardCell,
  /** The employee column's second line: gifts to joint committees that transferred only to this member, by their own name and id. */
  viaJoint: z.object({
    cell: boardCell,
    committees: z.array(z.object({ committeeId: z.string(), name: z.string(), amountUsd: usd, rowCount: count })),
  }),
  pac: pacCell,
  lobbyists: lobbyistsCell,
});

const COLUMN = z.enum(["employees", "pac", "lobbyists"]);
const ROW_COLUMN = z.enum(["employees", "viaJoint", "pac", "lobbyists"]);

/** Rows set apart with their own sum, never added: memo lines, lobbyists' gifts dated before they were named, other LD-203 types. */
export const apartLine = z.object({
  bioguideId,
  name: z.string(),
  column: ROW_COLUMN,
  kind: z.enum(["memo", "before_named", "other_type"]),
  /** lda.gov's own name for an other item type. */
  type: z.string().nullable().default(null),
  amountUsd: usd,
  rowCount: count,
  sourceRefs: z.array(boardSourceRow),
});

export const sharedCommittee = z.object({
  committeeId: z.string(),
  name: z.string(),
  /** How many of this committee's members' own committees it transferred to, by FEC id; no member is named or credited. */
  membersTransferredTo: count,
  /** Its own sum and rows, or none when its reports carry no row (partial: the read was cut short). */
  cell: z.discriminatedUnion("kind", [figure, none]),
  memo: z.object({ amountUsd: usd, rowCount: count, sourceRefs: z.array(boardSourceRow) }).nullable().default(null),
});

export const unattributedCommittee = z.object({
  committeeId: z.string(),
  committeeName: z.string(),
  designation: z.string(),
  amountUsd: usd,
  rowCount: count,
  sourceRefs: z.array(boardSourceRow),
  unlinkedRows: count,
});

export const boardDetails = z.object({
  employersAsFiled: z.array(z.object({ employer: z.string(), rows: count })),
  /** Some employer read failed or was cut short: the row counts above leave rows out. Absent on older boards. */
  employersPartial: z.literal(true).optional(),
  /** Client records lda.gov's search returned whose name is not the company's: their lobbyists are not counted. */
  nearClients: z.array(z.object({ id: z.number().int(), name: z.string() })),
  /** Lobbyists' gifts whose form has only the member's last name: for the person to decide, never counted. */
  near: z.array(z.object({
    bioguideId, name: z.string(), lobbyist: z.string(), why: z.string(), amountUsd: usd, date: z.string().nullable().default(null), ref: recordRef, url: z.string().url().nullable().default(null),
  })),
  /** Rows with no filing link, by member and column (or by shared committee, `bioguideId` null). */
  unlinked: z.array(z.object({ bioguideId: bioguideId.nullable().default(null), name: z.string(), column: z.enum(["employees", "viaJoint", "pac", "lobbyists", "shared"]), count, refs: z.array(recordRef) })),
  unreadLobbyists: z.array(z.object({ id: z.number().int(), name: z.string(), reason: z.string() })),
  /** LD-203 lines since the start date that name no member of this committee: counted, not listed. could_not_check when some
   *  member's lobbyists' gifts were not read or not matched (the count would be wrong); partial when a lobbyist's reports went unread. */
  /** `waiting` (decision 067): client records wait for a person, so the count covers only the lobbyists counted; says so. */
  giftsMatchingNoMember: z.discriminatedUnion("kind", [z.object({ kind: z.literal("checked"), count, partial, waiting: z.string().optional() }), couldNotCheck]),
  /** The PAC's gifts as the receiving committees filed them (their Schedule A): a cross-check only, never added. Null until a
   *  person confirms the PAC. Per member: the receiving side's own sum, none, or could not check; partial when that read was cut short. */
  pacCrossCheck: z.object({ label: z.string(), rows: z.array(z.object({ bioguideId, name: z.string(), result: crossCheckResult })) }).nullable().default(null),
  /** Joint committees FEC links to no member (decision 056), in the closed section: the label and a count, never a sum. */
  unattributed: z.object({
    label: z.string(),
    note: z.string(),
    result: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("checked"), committeeCount: count, committees: z.array(unattributedCommittee), partial }),
      couldNotCheck,
    ]),
  }),
  howCounted: z.array(z.string()),
});

export const pacQuestion = z.object({
  committeeId: z.string(),
  name: z.string(),
  affiliatedCommitteeName: z.string().nullable().default(null),
  grade: z.enum(["two_sources", "one_source", "name_only", "not_graded"]),
  gradeText: z.string(),
  sources: z.array(z.object({
    source: z.enum(["fec", "ld203"]),
    says: z.enum(["names_it", "does_not_name_it", "could_not_read"]),
    text: z.string(),
    refs: z.array(z.object({ ref: recordRef, url: z.string().url().nullable().default(null) })),
  })),
  question: z.string(),
  answer: z.enum(["waiting", "yes", "no"]),
  answerText: z.string(),
});

/** Which client records count as the company: lda.gov client ids, never names (rule 3). `answer` null: not answered; []: none of
 *  these. `answerText`: the answer in words true for any reader; `savedText`: the unanswered state for a saved copy's reader. */
export const clientQuestion = z.object({
  legend: z.string(),
  question: z.string(),
  near: z.array(z.object({ id: z.number().int(), name: z.string(), forms: count.nullable().default(null) })),
  answer: z.array(z.number().int()).nullable().default(null),
  answerText: z.string(),
  savedText: z.string(),
});

export const CAVEAT_KEYS = [
  "could_not_check", "partial", "near_client", "shared", "unattributed", "pac_unconfirmed", "pac_declined",
  "name_on_form", "near", "unlinked", "unread_lobbyists", "sponsored", "apart", "no_pac",
] as const;

export const boardLabels = z.object({
  none: z.string(),
  partialNone: z.string(),
  couldNotCheck: z.string(),
  waiting: z.string(),
  notConfirmed: z.string(),
  /** A PAC cell when the company has no PAC set up (decision 066). Defaulted so boards saved before it still read. */
  noPac: z.string().default("No PAC set up for this company"),
  /** A not_counted lobbyists cell (decision 067), naming how many client records are waiting. Defaulted for older boards. */
  notCounted: z.string().default("Not counted: client records named like this company are not confirmed"),
  partial: z.string(),
  viaJoint: z.string(),
  nameOnForm: z.string(),
  sponsored: z.string(),
  unlinked: z.string(),
});

export const committeeBoardProps = z.object({
  committee: z.object({ code: z.string(), name: z.string().nullable().default(null) }),
  company: z.object({ slug: z.string(), label: z.string() }),
  /** YYYY-MM-DD: the earliest gift date read. */
  since: z.string(),
  /** The "Everyone" wording: the same facts in plainer sentences. */
  plain: z.boolean(),
  columns: z.array(z.object({ key: COLUMN, heading: z.string(), says: z.string(), tag: z.string().nullable().default(null) })).length(3),
  labels: boardLabels,
  /** Alphabetical by last name; the screen never ranks by dollars on its own. */
  rows: z.array(boardRow),
  /** could_not_check when no member's joint-committee transfers were read; partial when some were not, or were cut short. */
  shared: z.object({
    label: z.string(),
    note: z.string(),
    result: z.discriminatedUnion("kind", [z.object({ kind: z.literal("checked"), committees: z.array(sharedCommittee), partial }), couldNotCheck]),
  }),
  apart: z.object({ note: z.string(), lines: z.array(apartLine) }),
  details: boardDetails,
  /** null: the company has no PAC set up, so there is nothing to confirm (decision 066). */
  pacQuestion: pacQuestion.nullable().default(null), // null: no PAC set up (decision 066); the Renderer drops nulls, so absent reads as null
  caveats: z.array(z.object({ key: z.enum(CAVEAT_KEYS), text: z.string().min(1) })),
  footer: z.object({ seats: count, rosterAsOf: z.string(), lines: z.array(z.string()) }),
  /** The PAC answer in words true for a reader who did not give it: a saved copy or a shared link (decision 063), never "you".
   *  The same facts as pacQuestion.answerText, labels.waiting and notConfirmed, and the pac_unconfirmed or pac_declined caveat
   *  (`pacCaveat`, null when neither is on the board). */
  saved: z.object({
    answerText: z.string(), waiting: z.string(), notConfirmed: z.string(), pacCaveat: z.string().nullable().default(null),
    /** A company resolved by its spellings (decision 066): a footer line for a saved copy naming the ticked spellings. */
    spellingsLine: z.string().nullable().default(null),
  }),
  /** Lobbying client records lda.gov holds under names like the company's, for a person to confirm by id (decision 067); null for
   *  a company set up, or when there is none. Last, so boards written before it read back with it null. */
  clientQuestion: clientQuestion.nullable().default(null),
});

export type CommitteeBoardProps = z.infer<typeof committeeBoardProps>;
export type BoardRow = z.infer<typeof boardRow>;
export type BoardCell = z.infer<typeof boardCell>;
export type LobbyistsCell = z.infer<typeof lobbyistsCell>;
export type PacCell = z.infer<typeof pacCell>;
export type BoardSourceRow = z.infer<typeof boardSourceRow>;
export type ApartLine = z.infer<typeof apartLine>;
export type SharedCommittee = z.infer<typeof sharedCommittee>;
export type CrossCheckResult = z.infer<typeof crossCheckResult>;
export type BoardDetails = z.infer<typeof boardDetails>;
export type PacQuestionProps = z.infer<typeof pacQuestion>;
export type ClientQuestionProps = z.infer<typeof clientQuestion>;
export type BoardLabels = z.infer<typeof boardLabels>;
export type SharedBlock = CommitteeBoardProps["shared"];
export type GiftsMatchingNoMember = BoardDetails["giftsMatchingNoMember"];
export type CaveatKey = (typeof CAVEAT_KEYS)[number];
