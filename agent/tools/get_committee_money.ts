import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description: "Receipts of one FEC committee in a two-year period, each with its filing image. Evidence for the panel only: it never backs a solid map line.",
  inputSchema: z.object({ committeeId: z.string().regex(/^C\d{8}$/), twoYearPeriod: z.number().int().min(2000).max(2100) }),
  async execute(input) {
    const [{ getCommitteeMoney }, { toolDeps }] = await Promise.all([import("../../lib/agent/tools"), import("../lib/deps")]);
    return getCommitteeMoney(input, toolDeps());
  },
});
