import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description: "Fetch a bill from Congress.gov (title, sponsor, actions). Evidence for the panel only: it never backs a solid map line.",
  inputSchema: z.object({ congress: z.number().int().min(100).max(130), type: z.enum(["hr", "s", "hjres", "sjres", "hres", "sres", "hconres", "sconres"]), number: z.number().int().min(1).max(99999) }),
  async execute(input) {
    const [{ getBillTool }, { toolDeps }] = await Promise.all([import("../../lib/agent/tools"), import("../lib/deps")]);
    return getBillTool(input, toolDeps());
  },
});
