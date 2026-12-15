import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description: "Fetch one lobbying filing by its uuid. Returns the filing with its ref, or none, or could_not_check.",
  inputSchema: z.object({ filing_uuid: z.uuid() }),
  async execute({ filing_uuid }) {
    const [{ getFilingTool }, { toolDeps }] = await Promise.all([import("../../lib/agent/tools"), import("../lib/deps")]);
    return getFilingTool(filing_uuid, toolDeps());
  },
});
