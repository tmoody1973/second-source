import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description: "Look up a member of Congress by bioguide id: name, party, state, chamber, and whether campaign records exist (an appointed senator has none, which is not zero dollars).",
  inputSchema: z.object({ bioguide_id: z.string().regex(/^[A-Z]\d{6}$/) }),
  async execute({ bioguide_id }) {
    const [{ getMemberTool }, legislators] = await Promise.all([import("../../lib/agent/tools"), import("../../lib/sources/legislators")]);
    return getMemberTool(bioguide_id, legislators);
  },
});
