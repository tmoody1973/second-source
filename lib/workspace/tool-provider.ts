// The one function map the panel's components call (CheckSteps, NearMatch): each name POSTs to /api/tools/<name>.
// It goes to the ToolProvider context only, never to the panel Renderer's toolProvider: model-written Query and Mutation
// statements must not call tools on render (Task 19 fix round 2, I2; supersedes ruling 5c).
import type { ToolMap } from "@/components/testing/tool-context";

const NAMES = ["get_filing", "get_lead", "get_links", "run_check", "resolve_near_match"] as const;

async function callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(`/api/tools/${name}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(args) });
  const body = (await res.json().catch(() => ({}))) as { error?: unknown };
  if (!res.ok) throw new Error(typeof body.error === "string" ? body.error : "The request could not be completed. Try again.");
  return body;
}

/**
 * The tool map for one investigation. run_check carries this investigation's id, over anything the caller passed, so the
 * server can test that the guest owns it (finding 5). Before the first answer there is no investigation, and no check to run.
 */
export function toolsFor(investigationId: string | null): ToolMap {
  const tools: ToolMap = Object.fromEntries(NAMES.map((n) => [n, (args: Record<string, unknown>) => callTool(n, args)]));
  return {
    ...tools,
    run_check: async (args) => {
      if (investigationId === null) throw new Error("Ask a question first: a check runs inside an investigation.");
      return callTool("run_check", { ...args, investigationId });
    },
  };
}
