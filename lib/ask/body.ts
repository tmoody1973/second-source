// The /api/ask request body (ruling 10). The 400 message names what is wrong and never echoes what was sent.
import { z } from "zod";
import { PERSONS } from "@/lib/openui/persons-core";

export const MAX_QUESTION_CHARS = 6000; // matches AskBox
export const MAX_NODE_ID_CHARS = 200;
export const TYPED_NODE_ID = /^(client|registrant|lobbyist|bill|committee|member):\S+$/;
/** The boxes a tap expands with the model (/api/tap): filed lobbying entities. A committee box opens its board and a member box its
 *  panel; neither draws a branch. */
export const BRANCH_NODE_ID = /^(client|registrant|lobbyist|bill):\S+$/;
/** A bill id's shape ("hr2698-119"), here and in the browser's /?bill= arrival. */
export const BILL_ID = /^[a-z]+\d+-\d+$/;
export const MAX_BILL_ID_CHARS = 40;

const shape = z.object({
  kind: z.enum(["first_answer", "panel"]),
  person: z.enum(PERSONS),
  investigationId: z.uuid().optional(),
  question: z.string().max(MAX_QUESTION_CHARS).optional(),
  nodeId: z.string().max(MAX_NODE_ID_CHARS).regex(TYPED_NODE_ID).optional(),
  /** The person's answer to the committee board's PAC question (rule 3, decision 063): only with a committee box's panel. */
  pacAnswer: z.enum(["yes", "no"]).optional(),
  /** The employer spellings a person ticked for a company not set up (decision 066): only with a first answer. Loose bounds here
   *  so the server can answer an oversized or odd set with a plain line (checkTicked); never trusted beyond that check. */
  employers: z.array(z.string().max(500)).max(200).optional(),
  /** The lda.gov client ids a person ticked on a board's client question (decision 067): only with a committee box's panel. Loose
   *  bounds here; the server answers an oversized set with a plain line and checks every id against the board it sent. */
  clients: z.array(z.number().int().nonnegative()).max(200).optional(),
  /** A bill box's identifier ("hr2698-119") to draw from its lobbying filings with no model call: only with a first answer. The shape
   *  is checked here; billMapRef checks the type and the Congress range. */
  bill: z.string().max(MAX_BILL_ID_CHARS).regex(BILL_ID).optional(),
});
export type AskBody = z.infer<typeof shape>;

export const askBody = shape.superRefine((b, ctx) => {
  if (b.kind === "first_answer" && (b.question ?? "").trim() === "") ctx.addIssue({ code: "custom", path: ["question"], message: "required for a first answer" });
  if (b.kind === "panel" && b.nodeId === undefined) ctx.addIssue({ code: "custom", path: ["nodeId"], message: "required for a panel" });
  if (b.kind === "panel" && b.investigationId === undefined) ctx.addIssue({ code: "custom", path: ["investigationId"], message: "required for a panel" }); // the node must be on a saved map
  if (b.pacAnswer !== undefined && !(b.kind === "panel" && b.nodeId?.startsWith("committee:"))) ctx.addIssue({ code: "custom", path: ["pacAnswer"], message: "only with a committee box's panel" });
  if (b.clients !== undefined && !(b.kind === "panel" && b.nodeId?.startsWith("committee:"))) ctx.addIssue({ code: "custom", path: ["clients"], message: "only with a committee box's panel" });
  if (b.employers !== undefined && b.kind !== "first_answer") ctx.addIssue({ code: "custom", path: ["employers"], message: "only with a first answer" });
  if (b.bill !== undefined && b.kind !== "first_answer") ctx.addIssue({ code: "custom", path: ["bill"], message: "only with a first answer" });
});

export type ParsedBody = { ok: true; body: AskBody } | { ok: false; message: string };

export function parseBody(raw: unknown): ParsedBody {
  const r = askBody.safeParse(raw);
  if (r.success) return { ok: true, body: r.data };
  // path and the validator's own wording only: zod's messages for these schemas name the rule, not the input
  const issues = r.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.code === "custom" ? i.message : `invalid (${i.code})`}`);
  return { ok: false, message: `Invalid request. ${[...new Set(issues)].join("; ")}` };
}
