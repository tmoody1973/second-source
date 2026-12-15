import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description: "Read a saved lead and the state of each of its checks by lead id.",
  inputSchema: z.object({ lead_id: z.uuid() }),
  async execute({ lead_id }, ctx) {
    const [{ getLeadTool }, { getDb }] = await Promise.all([import("../../lib/agent/lead-tools"), import("../../lib/db/client")]);
    return getLeadTool(getDb(), lead_id, ctx.session.id);
  },
});
