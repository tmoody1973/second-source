// What the agent's dynamic model and instructions read from a turn: the request header on the first message line.
// Relative imports only: agent/ files import this and eve bundles them.
import { PROMPTS } from "../../agent/lib/prompts.generated";
import { isBuilt } from "../openui/persons-core";
import { requestOf, type AgentRequest } from "./message";
import { MODEL_FOR } from "./models";

type TurnCtx = { readonly turn: { readonly input: readonly { readonly kind: string; readonly text?: string }[] } | null };
const FALLBACK: AgentRequest = { kind: "first_answer", person: "reporter" };

const requestIn = (ctx: TurnCtx): AgentRequest =>
  requestOf((ctx.turn?.input ?? []).flatMap((p) => (p.kind === "text" && p.text ? [p.text] : [])).join("\n")) ?? FALLBACK;

export const modelOf = (ctx: TurnCtx): string => MODEL_FOR[requestIn(ctx).kind];

export function instructionsOf(ctx: TurnCtx): string {
  const r = requestIn(ctx);
  const person = isBuilt(r.person) ? r.person : "reporter"; // student, advocacy and company get the reporter's until they are built
  return PROMPTS[`${r.kind}/${person}`] ?? "";
}
