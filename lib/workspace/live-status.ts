// Streaming wave, item 3: the one line that says what is happening now ("Counting the filings that name S. 1367 · Writing the
// map"), read off the working list's own state (./work-log.ts). It names only steps still running, so it never claims work
// that has finished or never began, and it is gone once the answer ends. plain: Everyone's words.
import type { WorkLog } from "./work-log";

type Step = WorkLog["entries"][number];

/** [the forms' own terms, Everyone's words] for a step still running. */
function phrase(x: Step): [string, string] {
  const bill = x.detail ?? "the bill";
  switch (x.step) {
    case "model":
      return x.first ? ["Reading the question", "Reading your question"] : ["Reading what came back", "Reading what came back"];
    case "search_lobbying":
      return ["Searching Senate LDA filings", "Searching the lobbying forms"];
    case "count_bill":
      return [`Counting the filings that name ${bill}`, `Counting the forms that name ${bill}`];
    case "get_bill":
      return [`Reading the Congress.gov record for ${bill}`, `Looking up ${bill}`];
    case "hunts":
    case "run_hunts":
      return ["Running the lead hunts", "Checking for possible leads"];
    case "get_filing":
      return ["Reading a filing", "Reading a form"];
    case "get_links":
      return ["Checking which lines the filings back", "Checking the lines on the map"];
    case "get_member":
      return ["Looking up a member of Congress", "Looking up a member of Congress"];
    case "get_committee_money":
      return ["Reading committee receipts", "Reading campaign money records"];
    case "get_lead":
      return ["Reading a saved lead", "Reading a saved lead"];
    case "records_map": {
      // The model could not answer (Job D): why, then what the wait is for. lda.gov's own wait is said beside it.
      const why = x.detail ?? "The model could not answer";
      return [`${why}: the map will be drawn from the filings once they are counted`, `${why}: the map will be drawn from the forms once they are counted`];
    }
  }
}

/** The line for `l` now, or null once the answer has ended. */
export function liveStatus(l: WorkLog, plain: boolean): string | null {
  if (l.phase !== "running") return null;
  const parts = new Set(l.entries.filter((x) => x.endMs === null).map((x) => phrase(x)[plain ? 1 : 0]));
  const wait = Math.max(-1, ...l.entries.filter((x) => x.endMs === null && x.waitSec !== undefined).map((x) => x.waitSec as number));
  if (wait >= 0) parts.add(`lda.gov asked us to wait ${wait} s`);
  else if (l.entries.some((x) => x.endMs === null && x.limited)) parts.add("lda.gov is limiting requests");
  if (l.mapStartMs !== null && l.panelStartMs === null) parts.add(plain ? "Drawing the map" : "Writing the map");
  if (l.panelStartMs !== null) parts.add(plain ? "Filling your panel" : "Filling the panel");
  return parts.size > 0 ? [...parts].join(" · ") : "Starting";
}
