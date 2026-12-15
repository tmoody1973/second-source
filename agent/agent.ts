// The Second Source agent: typed tools over filed records, and a model chosen per request (first answer: Sonnet; panel: Gemini Flash).
// defaultTools: false removes bash, file tools, web_fetch, web_search (rule 2: web text never reaches the panel unlabelled); agent/ (subagents, decision 014)
// is disabled in agent/tools. The route's first message line says which request this is (lib/ask/message.ts).
import { defineAgent, defineDynamic } from "eve";
import { modelOf } from "../lib/ask/turn";

export default defineAgent({
  defaultTools: false,
  reasoning: "low",
  model: defineDynamic((ctx) => modelOf(ctx)),
});
