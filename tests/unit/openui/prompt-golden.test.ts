import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { promptFor, type PromptKind } from "@/lib/openui/prompts";

// The prompts as saved in tests/fixtures/prompts. A change to any prompt shows up here as a diff to read and approve.
// Regenerate on purpose: delete the file and write promptFor(kind, person) to it.
describe("prompt text is stable", () => {
  for (const kind of ["first_answer", "tap_map", "panel"] as PromptKind[]) {
    for (const person of ["everyone", "reporter", "broadcast"] as const) {
      it(`${kind} / ${person} matches its saved text`, () => {
        expect(promptFor(kind, person)).toBe(readFileSync(`tests/fixtures/prompts/${kind}-${person}.txt`, "utf8"));
      });
    }
  }
});
