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

export const toolProvider: ToolMap = Object.fromEntries(NAMES.map((n) => [n, (args: Record<string, unknown>) => callTool(n, args)]));
