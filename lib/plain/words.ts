// Task 31: the plain words Everyone sees in place of the filings' official terms. One pure function over the text the app
// itself writes (server figure statements, map labels, the legend, receipts), so the official wording is one click away: the
// same text drawn with plain off. Model-written prose is not rewritten; the Everyone prompt asks for plain words instead.
import { periodWords } from "./summary";

export type WordingOptions = { readonly bill: boolean };

/** Short labels, units, badges and tags, swapped only when they are the whole text. */
const EXACT: Readonly<Record<string, string>> = {
  client: "organization",
  clients: "organizations",
  firm: "lobbying firm",
  firms: "lobbying firms",
  filing: "form",
  filings: "forms",
  Filing: "Form",
  Organization: "Company or group",
  Registration: "Sign-up form",
  "Registration amendment": "Sign-up correction",
  Amendment: "Correction",
  Termination: "End of lobbying",
  "Termination amendment": "End of lobbying, corrected",
  From: "Filed by",
  To: "For",
};

const PERIOD = /\b(Q[1-4]|Mid-year|Year-end) (\d{4})\b/g;

/** Phrases inside longer text, in order: the longer phrase before any word it contains. */
const phrases = (o: WordingOptions): readonly (readonly [RegExp, string])[] => {
  const quarter = o.bill ? "for all their lobbying that quarter, not just this bill" : "for all their lobbying that quarter";
  return [
    [/whole filings, all issues/g, o.bill ? "for all their lobbying in those quarters, not just this bill" : "for all their lobbying in those quarters"],
    [/whole filing, all issues/g, quarter],
    [/whole filing/g, quarter],
    [/Amounts on these filings cover all issues, not this bill alone\./g, "Amounts on these forms cover all their lobbying that quarter, not just this bill."],
    [/Reported income and expenses/g, "Reported: paid to lobbying firms, or spent on its own lobbying"],
    [/reported income or expenses/g, "reported paid to a lobbying firm, or spent on its own lobbying"],
    [/Distinct clients, by filed client id/g, "Organizations that hired them, counted by the ID number on the form"],
    [/Distinct lobbying firms, by filed registrant id/g, "Lobbying firms, counted by the ID number on the form"],
    [/Filings in these records/g, "Government forms in these records"],
    [/Latest filing posted/g, "Newest form posted"],
    [/Reported dollars by firm/g, "Reported pay, by lobbying firm"],
    [/Reported dollars by client/g, "Reported pay, by who hired them"],
    [/Reported dollars by quarter/g, "Reported pay, three months at a time"],
    [/an amendment replaces the report it corrects/g, "a corrected form replaces the one it fixes"],
    [/filed "on behalf of" another firm/g, "reported by a firm hired through another firm"],
    [/Filings with no amount/g, "Forms with no dollar amount"],
    [/Registrations and reports that give no figure/g, "Sign-up forms and reports that give no dollar amount"],
    [/Filings that name it/g, "Forms that name it"],
    [/Filings that list this lobbyist/g, "Forms that list this lobbyist"],
    [/Clients on these filings/g, "Who hired them, on these forms"],
    [/\bClient: /g, "Who hired them: "],
    [/\bFirm: /g, "Lobbying firm: "],
    [/\bregistrants\b/g, "lobbying firms"],
    [/\bregistrant\b/g, "lobbying firm"],
    [/\bclients\b/g, "organizations that hired them"],
    [/\bfilings\b/g, "forms"],
    [/\bfiling\b/g, "form"],
    [/\bamendment\b/g, "correction"],
    // A lead headline: "The ... filing shows income of $X".
    [/\bshows income\b/g, "shows pay to the firm"],
    [/\bshows expenses\b/g, "shows spending on its own lobbying"],
    [/\bexpenses, reported by the filer\b/g, "spent on lobbying, as the filer reported it"], // an affiliate's receipt (review I2)
    [/\bincome\b/g, "paid to the firm"],
    [/\bexpenses\b/g, "spent on its own lobbying"],
  ];
};

/** The text in Everyone's words; text with no official term comes back unchanged. */
export function plainText(text: string, o: WordingOptions): string {
  const exact = EXACT[text];
  if (exact !== undefined) return exact;
  const swapped = phrases(o).reduce((s, [re, to]) => s.replace(re, to), text);
  return swapped.replace(PERIOD, (m) => periodWords(m));
}

/** What a filing's raw-ref chip says in Everyone, in place of "LDA · abc974e3". */
export const PLAIN_SOURCE_LABEL = "See the government form";
