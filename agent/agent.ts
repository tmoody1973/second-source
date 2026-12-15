// The Second Source agent: typed tools over filed records, and a model chosen per request (first answer: Sonnet; panel: Gemini Flash).
// The route's first message line says which (lib/ask/message.ts); the dynamic model reads it back from the turn's input.
import { defineAgent, defineDynamic } from "eve";
import { requestOf } from "../lib/ask/message";
import { MODEL_FOR } from "../lib/ask/models";
import type { UserPart } from "eve/events";

const firstText = (parts: readonly UserPart[] | undefined): string => parts?.flatMap((p) => (p.kind === "text" ? [p.text] : [])).join("\n") ?? "";

export default defineAgent({
  reasoning: "low",
  model: defineDynamic((ctx) => MODEL_FOR[requestOf(firstText(ctx.turn?.input))?.kind ?? "first_answer"]),
});
