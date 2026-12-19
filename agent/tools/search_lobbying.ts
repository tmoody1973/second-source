import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description:
    "Search Lobbying Disclosure Act filings (lda.gov). Returns each filing with its ref (cite it in a MapLink), client, registrant, amount (whole filing, all issues) and activities, and `hunts`: the six lead hunts already run over the first 40 filings, with each saved lead and the checks that could rule it out (show a lead only by its returned id; never write a lead of your own). Use quoted names for exact matches. For a bill, put only its number in filing_specific_lobbying_issues (\"S. 1367\", or \"S. 1367 / H.R. 2794\" with a companion the question names): the app searches every spelling in one Congress, the filing_year's, or the current one when you give no year, and returns `bill` saying which. Give filing_year only when the question names a year or a Congress; for a bill it picks the Congress, and both of its years are searched. A could_not_check or none answer is the answer: say so and draw nothing.",
  inputSchema: z.object({
    client_name: z.string().max(200).optional(),
    registrant_name: z.string().max(200).optional(),
    lobbyist_name: z.string().max(200).optional(),
    filing_year: z.number().int().min(1999).max(2100).optional(),
    filing_period: z.string().max(40).optional(),
    filing_specific_lobbying_issues: z.string().max(200).optional(),
    client_id: z.number().int().optional(),
    registrant_id: z.number().int().optional(),
  }),
  // An async generator (eve: "Stream preliminary tool results"): lda.gov's waits and the filings read so far go out as
  // call.progress while it runs (Task 12); only the last yield, the search's result, reaches the model.
  async *execute(input) {
    const [{ searchWithProgress }, { toolDeps }] = await Promise.all([import("../../lib/agent/progress"), import("../lib/deps")]);
    yield* searchWithProgress(input, toolDeps());
  },
});
