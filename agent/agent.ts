// The Second Source agent: typed tools over filed records, and a model chosen per request (first answer: Sonnet; panel: Gemini Flash).
// defaultTools: false removes bash, file tools, web_fetch, web_search (rule 2: web text never reaches the panel unlabelled); agent/ (subagents, decision 014)
// is disabled in agent/tools. The route's first message line says which request this is (lib/ask/message.ts).
import { defineAgent, defineDynamic } from "eve";
import { modelOf } from "../lib/ask/turn";

// Final review, Important 2: eve 1.11 has no cap on steps per turn. It asks limits.sessionUsage before every model call, and each
// step re-reads the history, so a cap on the session's whole use bounds the steps. A measured first answer is about 25 cents,
// 120k input and 4k output tokens; these are about four times that. Sessions here are one request each, and nobody can answer
// the continuation prompt, so the turn pauses and the route ends the reply (lib/ask/eve-events.ts turn.paused).
export const SESSION_CAP = { costUsd: 1, inputTokens: 1_000_000, outputTokens: 20_000 } as const;

export default defineAgent({
  defaultTools: false,
  reasoning: "low",
  model: defineDynamic((ctx) => modelOf(ctx)),
  limits: {
    // total, not window: approving a continuation must never buy more
    sessionUsage: ({ total }) =>
      (total.costUsd ?? 0) >= SESSION_CAP.costUsd || total.inputTokens >= SESSION_CAP.inputTokens || total.outputTokens >= SESSION_CAP.outputTokens,
  },
});
