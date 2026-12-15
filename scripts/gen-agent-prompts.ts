// Writes agent/lib/prompts.generated.ts from promptFor, so the agent's instructions are the app's prompts and cannot drift.
// Run: npm run agent:prompt   (tests/unit/agent/prompts.test.ts fails if the file is out of date)
import { writeFileSync } from "node:fs";
import { AGENT_PROMPT_KEYS, renderPromptsModule } from "../lib/ask/prompts-module";

writeFileSync("agent/lib/prompts.generated.ts", renderPromptsModule());
process.stdout.write(`wrote ${AGENT_PROMPT_KEYS.length} prompts\n`);
