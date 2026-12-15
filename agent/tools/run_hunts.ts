import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description: "Run the six lead hunts over filings you already fetched. Returns saved leads, each with the checks that could rule it out. Show a lead only by its returned id; never write a lead of your own.",
  inputSchema: z.object({ filing_uuids: z.array(z.uuid()).min(1).max(40) }),
  async execute({ filing_uuids }, ctx) {
    const [{ runHuntsTool }, { getDb }] = await Promise.all([import("../../lib/agent/lead-tools"), import("../../lib/db/client")]);
    return runHuntsTool(getDb(), filing_uuids, ctx.session.id);
  },
});
