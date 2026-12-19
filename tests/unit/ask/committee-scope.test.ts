// A question that names a committee and a company (Task 8): read from the question's words alone, by the roster's committee names
// and the confirmed companies' labels. Exact names only: nothing fuzzy, and an unknown name is "unknown", never a guess.
import { describe, expect, it } from "vitest";
import { committeeScope, parseCommitteeQuestion } from "@/lib/ask/committee-scope";

const BANKING = { committeeCode: "SSBK", companySlug: "anthropic" };

describe("parseCommitteeQuestion", () => {
  it("reads the Banking question and its variants", () => {
    for (const q of [
      "Which Senate Banking members appear in Anthropic's money records?",
      "which senate banking members appear in anthropic's money records",
      "  Which Senate Banking Committee members appear in Anthropic’s money records? ",
      "Which members of the Senate Banking Committee appear in Anthropic's money records?",
      "Which members of the Senate Committee on Banking, Housing, and Urban Affairs appear in Anthropic's money records?",
      "What Senate Committee on Banking, Housing, and Urban Affairs members appear in ANTHROPIC's money records?",
    ]) expect(parseCommitteeQuestion(q), q).toEqual(BANKING);
  });

  it("reads another Senate committee by its roster name", () => {
    expect(parseCommitteeQuestion("Which Senate Committee on Finance members appear in Anthropic's money records?")).toEqual({ committeeCode: "SSFI", companySlug: "anthropic" });
  });

  it("an unknown committee or company is null, and so is anything close but not exact", () => {
    for (const q of [
      "Which Senate Bank members appear in Anthropic's money records?",
      "Which Senate Bankng members appear in Anthropic's money records?",
      "Which Banking members appear in Anthropic's money records?",
      "Which Senate Banking members appear in Anthropik's money records?",
      "Which Senate Banking members appear in OpenAI's money records?",
      "Which House Committee on Financial Services members appear in Anthropic's money records?",
    ]) expect(parseCommitteeQuestion(q), q).toBeNull();
  });

  it("a question of another shape is not a committee question at all", () => {
    for (const q of ["Whose lobbying forms name Anthropic?", "Who lobbied on S. 1367?", "Senate Banking Anthropic"]) {
      expect(parseCommitteeQuestion(q)).toBeNull();
      expect(committeeScope(q)).toBeNull();
    }
  });
});

describe("committeeScope", () => {
  it("tells a committee question it cannot answer from one that is not a committee question", () => {
    expect(committeeScope("Which Senate Banking members appear in Anthropic's money records?")).toEqual({ status: "ok", ...BANKING });
    expect(committeeScope("Which Senate Bank members appear in Anthropic's money records?")).toEqual({ status: "unknown" });
    expect(committeeScope("Which Senate Banking members appear in OpenAI's money records?")).toEqual({ status: "unknown" });
  });
});
