// The home screen's saved examples (Task 27): each opens a shared link's saved copy (/s/<id>), which replays the records
// and web results saved with it, so a click makes no search and spends nothing (rule 7). The copies were made by the app's
// own Share button on live runs, 2026-12-17; the lines below say only what those copies show.
// The share rows live in the database: they must be copied to production before these links work there (task-27-report.md).

export type Example = {
  readonly question: string;
  readonly shareId: string;
  /** When the copy was saved, ISO; shown as "Saved <date>" in Eastern time, like the shared link's own label. */
  readonly savedAt: string;
  /** One line of what the copy shows, in the app's own words. */
  readonly shows: string;
};

export const EXAMPLES: readonly Example[] = [
  {
    question: "Whose lobbying forms name Anthropic?",
    shareId: "w_mBJMROWYKI49Ht_E-bOw",
    savedAt: "2026-12-18T02:40:42.386Z",
    // Rules review minor 5: no counts or dollars here. This file cannot compute them from the share rows, so the saved copy says them.
    shows: "The firms on Anthropic's newest lobbying forms. Tap a firm to see its reports, and a news story's figure checked against them.",
  },
  {
    question: "Whose lobbying forms name Ravelry?",
    shareId: "oNtHCbIr3ULM9kZm9orLeA",
    savedAt: "2026-12-18T02:45:59.899Z",
    shows: "No records found, and nothing drawn: a search that finds nothing says so.",
  },
];
