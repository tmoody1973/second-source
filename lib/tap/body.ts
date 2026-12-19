// The /api/tap request body. The browser's map is not part of it: the server loads the saved, checked map (task 18, ruling 1).
import { z } from "zod";
import { BRANCH_NODE_ID, MAX_NODE_ID_CHARS } from "@/lib/ask/body";
import { PERSONS } from "@/lib/openui/persons-core";

const shape = z.object({
  person: z.enum(PERSONS),
  investigationId: z.uuid(),
  nodeId: z.string().max(MAX_NODE_ID_CHARS).regex(BRANCH_NODE_ID), // a committee or member box draws no branch
});
export type TapBody = z.infer<typeof shape>;
export type ParsedTapBody = { ok: true; body: TapBody } | { ok: false; message: string };

export function parseTapBody(raw: unknown): ParsedTapBody {
  const r = shape.safeParse(raw);
  if (r.success) return { ok: true, body: r.data };
  // path and the validator's own rule only: never the input
  const issues = r.error.issues.map((i) => `${i.path.join(".") || "body"}: invalid (${i.code})`);
  return { ok: false, message: `Invalid request. ${[...new Set(issues)].join("; ")}` };
}
