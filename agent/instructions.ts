// Instructions are the app's own prompts (generated from promptFor, see npm run agent:prompt), picked by the request's first line.
import { defineDynamic, defineInstructions } from "eve/instructions";
import { instructionsOf } from "../lib/ask/turn";

export default defineDynamic((ctx) => defineInstructions({ content: instructionsOf(ctx) }));
