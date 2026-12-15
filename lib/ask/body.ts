// The /api/ask request body (ruling 10). The 400 message names what is wrong and never echoes what was sent.
import { z } from "zod";
import { PERSONS } from "@/lib/openui/persons-core";

export const MAX_QUESTION_CHARS = 6000; // matches AskBox
export const MAX_NODE_ID_CHARS = 200;
export const TYPED_NODE_ID = /^(client|registrant|lobbyist|bill):\S+$/;

const shape = z.object({
  kind: z.enum(["first_answer", "panel"]),
  person: z.enum(PERSONS),
  investigationId: z.uuid().optional(),
  question: z.string().max(MAX_QUESTION_CHARS).optional(),
  nodeId: z.string().max(MAX_NODE_ID_CHARS).regex(TYPED_NODE_ID).optional(),
});
export type AskBody = z.infer<typeof shape>;

export const askBody = shape.superRefine((b, ctx) => {
  if (b.kind === "first_answer" && (b.question ?? "").trim() === "") ctx.addIssue({ code: "custom", path: ["question"], message: "required for a first answer" });
  if (b.kind === "panel" && b.nodeId === undefined) ctx.addIssue({ code: "custom", path: ["nodeId"], message: "required for a panel" });
  if (b.kind === "panel" && b.investigationId === undefined) ctx.addIssue({ code: "custom", path: ["investigationId"], message: "required for a panel" }); // the node must be on a saved map
});

export type ParsedBody = { ok: true; body: AskBody } | { ok: false; message: string };

export function parseBody(raw: unknown): ParsedBody {
  const r = askBody.safeParse(raw);
  if (r.success) return { ok: true, body: r.data };
  // path and the validator's own wording only: zod's messages for these schemas name the rule, not the input
  const issues = r.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.code === "custom" ? i.message : `invalid (${i.code})`}`);
  return { ok: false, message: `Invalid request. ${[...new Set(issues)].join("; ")}` };
}
