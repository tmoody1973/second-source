import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description: "For filings you already fetched, list the typed links each one can back (hired, lists_lobbyist, lobbied_on), already checked against the filing. Draw only links with verdict solid.",
  inputSchema: z.object({ filing_uuids: z.array(z.uuid()).min(1).max(25) }),
  async execute({ filing_uuids }) {
    const [{ getLinks }, { getDb }] = await Promise.all([import("../../lib/agent/lead-tools"), import("../../lib/db/client")]);
    return getLinks(getDb(), filing_uuids);
  },
});
