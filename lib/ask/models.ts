// Which model answers which kind of request (ruling 7). Both run at low reasoning effort (agent.ts).
import type { ChatModel } from "../model/gateway";
import type { AskKind } from "./message";

export const MODEL_FOR: Record<AskKind, ChatModel> = {
  first_answer: "anthropic/claude-sonnet-5.5",
  panel: "google/gemini-3.8-flash",
};
