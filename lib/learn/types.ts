// Task 32: the five "New to this?" screens' facts, as plain data. Written by code from records only: the saved S. 1367 story
// (./story.ts, Task 32a), any finished investigation's checked map (./from-map.ts, 32b), or a bill picked from a topic (32c).
// A piece the records do not have is null, and each screen has a defined, honest version for it (./walk.ts).
// Apart from ./story.ts so the browser never loads the saved records.

export type StoryLink = { readonly name: string; readonly url: string };

export type LearnBill = {
  /** "S. 1367" */
  readonly label: string;
  /** The title on the bill's Congress.gov record; null when the app holds no record (the label alone is shown). */
  readonly title: string | null;
  /** billLine: what Congress.gov says it is, and whether it has passed. */
  readonly line: string;
  /** Congress's researchers' own first sentence, quoted; null when none is published or read. */
  readonly summary: string | null;
  /** That sentence in plain words, shown beside it; written by hand for the saved story only. */
  readonly gloss: string | null;
  readonly url: string;
  /** Which bill this is, and which it is not: namesakes, another Congress, other bills on the map. Shown under the bill. */
  readonly scope: readonly string[];
  /** "April 9, 2025: “Read twice and referred …”"; null when the record was not read. */
  readonly latestAction: string | null;
  /** The day these records were read, in words. */
  readonly checked: string;
};

export type LearnThread = {
  /** The organization the story follows, as its form names it. */
  readonly client: string;
  readonly short: string;
  /** The outside lobbying firm that filed the form; null when the organization filed for itself (in-house). */
  readonly firm: string | null;
  /** "$110,000"; null when the form gives no dollar amount. */
  readonly amount: string | null;
  /** The words under the big figure: "paid to the firm", "spent on lobbying", "on this form". */
  readonly under: string;
  /** The Task 31 summary sentence for this one form: the filer is the one who reports. */
  readonly sentence: string;
  /** What a box on the map says, in plain words and in the form's own words; null with no amount. */
  readonly box: string | null;
  readonly boxOfficial: string | null;
  readonly caveat: string;
  /** The form's own words for what was lobbied on; null when the app did not read them. */
  readonly activity: string | null;
  /** The day the form was posted, in words; null when it carries none. */
  readonly posted: string | null;
  readonly url: string;
};

export type LearnStory = {
  /** Screen 1's heading: the bill, or the question when no bill is on the map. */
  readonly heading: string;
  /** "How many companies and groups lobbied on it?" */
  readonly ask: string;
  readonly bill: LearnBill | null;
  /** Said instead of the bill when there is none: which forms the story follows. */
  readonly noBill: string | null;
  /** No checked lobbying form at all: the one screen shown, and why. Null when there are forms. */
  readonly empty: string | null;
  readonly guesses: readonly { readonly label: string; readonly value: number }[];
  readonly count: {
    readonly names: number;
    /** "company and group names", "organizations", "organization". */
    readonly unit: string;
    readonly forms: number;
    readonly months: string;
    readonly how: string;
    readonly source: string;
    /** How many of how many: the forms here are not all there are. Null when nothing was left out. */
    readonly shown: string | null;
    /** The line before the list of names. */
    readonly lead: string;
  };
  readonly featured: readonly StoryLink[];
  /** An organization that files its own forms, for contrast with a hired firm; null when none is in the records. */
  readonly inHouse: StoryLink | null;
  /** An organization that hired a firm, for contrast when the thread files for itself; null when none is in the records. */
  readonly hired: (StoryLink & { readonly firm: string }) | null;
  readonly thread: LearnThread | null;
  readonly unknowns: {
    /** Who the form says was contacted, in plain case; null when the app did not read it. */
    readonly contacted: string | null;
  };
  /** The last screen's way on: the normal search with a question typed in. Null where the walkthrough was opened from a map. */
  readonly search: {
    readonly href: string;
    readonly label: string;
    /** "s1367-119": the one bill the story follows, for "Show on the map" (/?bill=…); absent when no bill id is known. */
    readonly bill?: string;
  } | null;
};
