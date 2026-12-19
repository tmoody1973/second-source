// Every fixed sentence the committee board says, in two wordings: detailed, and plain for the "Everyone" setting. Both say the
// same facts; plain never drops a caveat (a key missing a plain line does not compile). Records and dates only (rule 4): never
// "received money", "donated by", "influence", "lobbied for" or "against", nothing about a hearing or a vote. Pure.
import { PAC_LABEL, UNATTRIBUTED_LABEL, UNATTRIBUTED_NOTE } from "@/lib/money/channels";
import type { BoardLabels, CaveatKey } from "@/lib/openui/committee-board-schema";

type Two = readonly [detailed: string, plain: string];
const pick = (t: Two, plain: boolean): string => (plain ? t[1] : t[0]);

export type Ctx = { company: string; seats: number; rosterAsOf: string; nearClients: number };

const CAVEATS: Record<CaveatKey, (c: Ctx) => Two> = {
  could_not_check: () => [
    "Some cells say could not check: the source did not answer, or nothing could be asked of it. Those are not zeros.",
    "Some boxes say could not check. That means the records could not be read, not that there are none.",
  ],
  partial: () => [
    "Some figures are partial: a read was cut short (a page limit, or a lobbyist's reports could not be read), so a figure may be low.",
    "Some numbers are marked partial: not every record could be read, so the real number may be higher.",
  ],
  near_client: (c) => [
    `${c.nearClients} lobbying client record(s) lda.gov's search returned are not ${c.company}'s by name; their lobbyists are not counted.`,
    `Some lobbying clients with names like ${c.company}'s are not counted. They are listed under how this was counted.`,
  ],
  shared: () => [
    "Joint committees that transferred to the committees of more than one member are shown once, apart, and credited to no single member.",
    "Some joint fundraising committees transferred funds to several senators' committees. They are shown once, on their own, under no one senator.",
  ],
  unattributed: () => [`${UNATTRIBUTED_LABEL}. ${UNATTRIBUTED_NOTE}`, `${UNATTRIBUTED_LABEL}. ${UNATTRIBUTED_NOTE}`],
  pac_unconfirmed: (c) => [
    `The PAC column waits for a person to confirm the PAC: its tie to ${c.company} is a name match, not a shared id.`,
    `The PAC's gifts are not shown until you confirm it is ${c.company}'s PAC.`,
  ],
  pac_declined: (c) => [
    "A person answered no to the PAC question, so no figure from that PAC is shown.",
    `You said this PAC is not ${c.company}'s, so its gifts are not shown.`,
  ],
  name_on_form: () => [
    "Lobbyists' gifts are tied to a member by the name written on the form, not by an id.",
    "For lobbyists' gifts, the senator is matched by the name written on the form.",
  ],
  near: () => [
    "Lobbyists' gifts whose form has only a member's last name are listed apart for you to judge and are not counted.",
    "Some lobbyists' gifts only share a senator's last name. They are listed for you to check and are not counted.",
  ],
  unlinked: () => ["Rows with no filing link are listed and not counted.", "Records that do not link to a filing are listed but not counted."],
  unread_lobbyists: () => [
    "Some lobbyists' reports could not be read; what they gave is unknown.",
    "Some lobbyists' reports could not be read, so their gifts are unknown.",
  ],
  no_pac: (c) => [
    `No PAC is set up for ${c.company}: the board was built from the employer spellings a person picked and does not look for a PAC, so the PAC column is empty. That is not "no records found".`,
    `The board does not look for a PAC for ${c.company}, so the PAC column is empty. That does not mean there is none.`,
  ],
  sponsored: () => [
    "Some PAC gifts went to a committee the member sponsors (a leadership PAC), not to the campaign; that committee is named.",
    "Some PAC gifts went to a separate committee the senator sponsors, not the campaign. That committee is named.",
  ],
  apart: () => [
    "Memo lines, lobbyists' gifts dated before the lobbyist was first named, and other LD-203 item types are listed apart with their own sums.",
    "Some records are a different kind (memo lines, gifts from before a lobbyist was named, other report items). They are listed on their own.",
  ],
};

export const caveatText = (key: CaveatKey, c: Ctx, plain: boolean): string => pick(CAVEATS[key](c), plain);

export function labels(plain: boolean): Omit<BoardLabels, "notCounted"> {
  return {
    none: "No records found",
    partialNone: pick(["None in the part that was read; the read was cut short, so this is not \"no records found\"", "None found so far, but not every record could be read"], plain),
    couldNotCheck: "Could not check",
    waiting: "Waiting for you to confirm the PAC",
    notConfirmed: pick(["Not shown: a person answered that this PAC is not the company's", "Not shown: you said this PAC is not the company's"], plain),
    noPac: pick(["No PAC set up for this company: none is looked for", "No PAC is set up for this company"], plain),
    partial: pick(["Partial: the read was cut short", "Partial: not every record could be read"], plain),
    viaJoint: "via joint committee",
    nameOnForm: "name on form",
    sponsored: "committee sponsored by this member",
    unlinked: pick(["rows with no filing link, not counted", "records with no link to a filing, not counted"], plain),
  };
}

export function columns(company: string, plain: boolean) {
  return [
    { key: "employees" as const, heading: "Employee gifts", tag: null, says: pick([
      `Gifts from people who list ${company} as employer, on the member's own committees (FEC Schedule A)`,
      `Gifts from people who wrote ${company} as their employer, to the senator's own committees`,
    ], plain) },
    { key: "pac" as const, heading: "PAC", tag: null, says: pick([
      `From the PAC, ${PAC_LABEL} (its own Schedule B)`,
      `Gifts the PAC reported to the senator's committees, ${PAC_LABEL}`,
    ], plain) },
    { key: "lobbyists" as const, heading: "Lobbyists' gifts", tag: "name on form", says: pick([
      `Campaign gifts on or after the lobbyist was first named on ${company}'s forms (LD-203 reports, by lobbyist id)`,
      `Campaign gifts by lobbyists named on ${company}'s lobbying forms, made after they were first named; the senator is matched by the name on the form`,
    ], plain) },
  ];
}

/** Decision 067: the count of gifts that matched no member while client records wait for a person's answer. */
export const NO_MEMBER_WAITING: Two = [
  "Counts only the lobbyists already counted: the lobbyists on the client records waiting for an answer are not counted yet.",
  "Counts only the lobbyists already counted; the clients waiting for an answer are not included yet.",
];
/** The same, for a company set up (no client question): the near client records sit outside its confirmed client names. */
export const NO_MEMBER_UNCONFIRMED: Two = [
  "Counts only the lobbyists already counted: the lobbyists on client records with a name like the company's that are not its confirmed client names are not counted.",
  "Counts only the lobbyists already counted; clients with a name close to the company's that are not counted as it are not included.",
];

/** The blocks under the table that are worked out from the members' cells: what each says when it could not be checked. Every
 *  state has both wordings, or this does not compile. */
export const BLOCK_UNCHECKED: Record<"shared" | "noMember", Two> = {
  shared: [
    "Could not check: the transfers onto the members' committees could not be read, so it is not known which joint committees are shared.",
    "Could not check: some records could not be read, so we do not know which joint committees are shared.",
  ],
  noMember: [
    "Could not check: some members' lobbyists' gifts could not be read or matched, so a count of gifts that matched no member would be wrong.",
    "Could not check: some records could not be read, so this count is not known.",
  ],
};

/** Why a cell could not be checked, for the screen: the data layer's own words, or a plain line by its fixed code. */
export function uncheckedNote(reason: string, detail: string | undefined, plain: boolean): string {
  if (!plain) return `Could not check: ${detail ?? reason}.`;
  if (reason === "no_candidate_id") return "Could not check: the public members list gives no FEC id for this senator, so FEC was not asked. This is not a zero.";
  if (reason === "not_in_legislators") return "Could not check: this seat is not in the public members list, so nothing was asked. This is not a zero.";
  return "Could not check: the records could not be read this time. This is not a zero.";
}

/** The PAC cross-check's receiving side when it could not be read. */
export const CROSS_CHECK_UNCHECKED: Two = [
  "Could not check: the receiving committees' reports could not be read.",
  "Could not check: the senators' committees' reports could not be read.",
];

export const SHARED_NOTE: Two = [
  "Joint fundraising committees that transferred to the committees of more than one member: each with its own sum, credited to no one member.",
  "Joint fundraising committees that transferred funds to several senators' committees. Each is shown once, with its own sum, under no one senator.",
];
export const APART_NOTE: Two = [
  "Each with its own sum, never added to a column: memo lines (memo code X), lobbyists' gifts dated before the lobbyist was first named, and other LD-203 item types.",
  "Each with its own sum and never added to a column: memo lines, lobbyists' gifts from before they were named, and other kinds of report items.",
];
export const CROSS_CHECK_LABEL: Two = [
  "The PAC's gifts as the receiving committees filed them (their Schedule A): a cross-check, never added",
  "The same PAC gifts as the senators' committees reported them: a check only, never added",
];

export function howCounted(plain: boolean): string[] {
  return plain
    ? [
        "Employee gifts: FEC matches employers by words, so every spelling found is listed with its count.",
        "Memo lines and records with no link to a filing are not counted.",
        "PAC: from the PAC's own report, matched to each senator's committee by FEC id.",
        "Lobbyists' gifts: only campaign gifts made after the company's forms first name the lobbyist are counted.",
      ]
    : [
        "Employee gifts: OpenFEC matches the employer by words; every spelling found is listed with its row count.",
        "Memo lines (memo code X) and rows with no filing link are not counted.",
        "PAC: the PAC's own Schedule B, each row matched to a member's committee by the recipient committee id the PAC filed.",
        "Lobbyists' gifts: campaign contributions whose recipient names are on the lobbyist's LD-203 form, dated on or after the first day of " +
          "the first quarter in which the company's lobbying forms name the lobbyist (matched by lobbyist id). Earlier or undated gifts, other " +
          "kinds of report items and gifts on a report with no filing link are listed apart and never added.",
      ];
}

export function footerLines(c: Ctx, plain: boolean): string[] {
  return plain
    ? [
        `The ${c.seats} senators on this committee as of ${c.rosterAsOf}, from the public congress-legislators list. This is not a list of who spoke at any hearing.`,
        "That date is when the congress-legislators snapshot in this app was taken.",
        "The three kinds of money are never added together.",
        "Names start in alphabetical order. Sorting by a column does not rank anyone.",
      ]
    : [
        `${c.seats} seats as listed by congress-legislators on ${c.rosterAsOf}; not a record of who spoke at any hearing.`,
        "The date is the congress-legislators snapshot's own date (the roster bundled with the app).",
        "The three columns are never added.",
        "Opens in alphabetical order by last name; a sorted column is not a ranking.",
      ];
}

/** The PAC answer for a reader who did not give it (a saved copy, decision 063): "the person who saved this", never "you". */
const SAVED_ANSWER: Record<"waiting" | "yes" | "no", Two> = {
  waiting: [
    "The person who saved this had not answered the PAC question, so nothing from this PAC is shown.",
    "No one had answered the PAC question when this was saved, so nothing from this PAC is shown.",
  ],
  yes: ["The person who saved this answered yes.", "The person who saved this answered yes."],
  no: [
    "The person who saved this answered no, so the PAC column shows nothing from this PAC.",
    "The person who saved this answered no, so nothing from this PAC is shown.",
  ],
};
const SAVED_CAVEAT: Record<"waiting" | "no", (company: string) => Two> = {
  waiting: (co) => [
    `The PAC column shows nothing: the PAC question was not answered before this was saved, and its tie to ${co} is a name match, not a shared id.`,
    `The PAC's gifts are not shown: no one confirmed it is ${co}'s PAC before this was saved.`,
  ],
  no: (co) => [
    "The person who saved this answered no to the PAC question, so no figure from that PAC is shown.",
    `The person who saved this said this PAC is not ${co}'s, so its gifts are not shown.`,
  ],
};

/** `hasPac` false: the company has no PAC set up (decision 066), so there is no answer and no PAC caveat to word. */
export function savedWords(answer: boolean | null, company: string, plain: boolean, hasPac = true) {
  const key = answer === null ? "waiting" : answer ? "yes" : "no";
  return {
    answerText: hasPac ? pick(SAVED_ANSWER[key], plain) : "",
    waiting: pick(["Not shown: the PAC question was not answered before this was saved", "Not shown: no one answered the PAC question before this was saved"], plain),
    notConfirmed: pick(["Not shown: the person who saved this answered that this PAC is not the company's", "Not shown: the person who saved this said this PAC is not the company's"], plain),
    pacCaveat: key === "yes" || !hasPac ? null : pick(SAVED_CAVEAT[key](company), plain),
  };
}

export { pick, type Two };
