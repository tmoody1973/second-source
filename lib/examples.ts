// The home screen's saved examples (Task 27): each opens a shared link's saved copy (/s/<id>), which replays the records
// and web results saved with it, so a click makes no search and spends nothing (rule 7). The copies were made by the app's
// own Share button on live runs, 2026-12-17; the lines below say only what those copies show.
// The share rows live in the database: they must be copied to production before these links work there (task-27-report.md).
// The third, the committee board (Task 10), was saved the same way on 2026-12-19 from a live, model-free board with the PAC
// answered yes; its share row is on the dev branch only until Tarik approves the production copy (decision 065). It is also the
// saved board a refused live committee board shows (lib/share/saved-board.ts).

/**
 * The owner of a saved example's investigation row, in every database the example is copied to (decision 065). The app only ever
 * writes `guest:<uuid>` (lib/limits/guest.ts accepts a UUID cookie and nothing else) or `user:<id>`, and every owner check is an
 * exact match, so no cookie or account can own, reopen or delete an example's link.
 */
export const EXAMPLE_OWNER = "example:saved-examples";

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
  {
    question: "Which Senate Banking members appear in Anthropic's money records?",
    shareId: "QzybFoys35J4GZfOWKjGJw",
    savedAt: "2026-12-19T08:22:09.963Z",
    shows: "Each Senate Banking seat against Anthropic's employee gifts, PAC gifts and lobbyists' gifts, in three columns that are never added. Every figure opens its filings.",
  },
];
