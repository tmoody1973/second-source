import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description:
    "Search Lobbying Disclosure Act filings (lda.senate.gov). Returns each filing with its ref (cite it in a MapLink), client, registrant, amount (whole filing, all issues) and activities, and `hunts`: the six lead hunts already run over the first 40 filings, with each saved lead and the checks that could rule it out (show a lead only by its returned id; never write a lead of your own). Use quoted names for exact matches. A could_not_check or none answer is the answer: say so and draw nothing.",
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
  async execute(input) {
    const [{ searchAndHunt }, { toolDeps }] = await Promise.all([import("../../lib/agent/lead-tools"), import("../lib/deps")]);
    return searchAndHunt(input, toolDeps());
  },
});
