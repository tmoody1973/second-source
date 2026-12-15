// Instructions are the app's own prompts (generated from promptFor, see npm run agent:prompt), picked by the request's first line.
import { defineDynamic, defineInstructions } from "eve/instructions";
import { requestOf } from "../lib/ask/message";
import { isBuilt } from "../lib/openui/persons-core";
import { PROMPTS } from "./lib/prompts.generated";

export default defineDynamic((ctx) => {
  const text = (ctx.turn?.input ?? []).flatMap((p) => (p.kind === "text" ? [p.text] : [])).join("\n");
  const r = requestOf(text) ?? { kind: "first_answer" as const, person: "reporter" as const };
  const person = isBuilt(r.person) ? r.person : "reporter"; // student, advocacy and company get the reporter's until they are built
  return defineInstructions({ content: PROMPTS[`${r.kind}/${person}`] ?? "" });
});
