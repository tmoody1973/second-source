// A question that names a committee and a company (Task 8, Task 11): read from the question's words alone, by the roster's committee
// names and the confirmed companies' labels. Exact committee names only: an unknown committee is "unknown", never a guess. A company
// not set up is kept as the words typed, marked as needing a person to pick its spellings (decision 066), never matched to another.
import { describe, expect, it } from "vitest";
import { committeeScope, MAX_COMPANY_CHARS, parseCommitteeQuestion } from "@/lib/ask/committee-scope";

const BANKING = { kind: "confirmed", committeeCode: "SSBK", companySlug: "anthropic" };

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
    expect(parseCommitteeQuestion("Which Senate Committee on Finance members appear in Anthropic's money records?")).toEqual({ ...BANKING, committeeCode: "SSFI" });
  });

  it("a company not set up is a request that needs resolving, with the name as typed (spaces tidied), never a near company", () => {
    expect(parseCommitteeQuestion("Which Senate Banking members appear in OpenAI's money records?")).toEqual({ kind: "needs_resolving", committeeCode: "SSBK", companyName: "OpenAI" });
    expect(parseCommitteeQuestion("Which Senate Banking members appear in Anthropik's money records?")).toEqual({ kind: "needs_resolving", committeeCode: "SSBK", companyName: "Anthropik" });
    expect(parseCommitteeQuestion("Which Senate Banking members appear in  Ravelry   LLC's money records?")).toEqual({ kind: "needs_resolving", committeeCode: "SSBK", companyName: "Ravelry LLC" });
  });

  it("an unknown committee is null whatever the company, and so is anything close but not exact", () => {
    for (const q of [
      "Which Senate Bank members appear in Anthropic's money records?",
      "Which Senate Bankng members appear in Anthropic's money records?",
      "Which Banking members appear in Anthropic's money records?",
      "Which Senate Bank members appear in OpenAI's money records?",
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
  it("says which of four it is: confirmed, needs resolving, unknown committee, or a company phrase it cannot read", () => {
    expect(committeeScope("Which Senate Banking members appear in Anthropic's money records?")).toEqual({ status: "ok", ...BANKING });
    expect(committeeScope("Which Senate Banking members appear in OpenAI's money records?")).toEqual({ status: "ok", kind: "needs_resolving", committeeCode: "SSBK", companyName: "OpenAI" });
    expect(committeeScope("Which Senate Bank members appear in Anthropic's money records?")).toEqual({ status: "unknown" });
  });

  it("a company phrase with no letter or digit, too long, or with control characters is unclear: answered plainly, never guessed", () => {
    for (const company of ["!!!", "- -", "…", "A".repeat(MAX_COMPANY_CHARS + 1), "Rav\u0007elry"]) {
      const q = `Which Senate Banking members appear in ${company}'s money records?`;
      expect(committeeScope(q), JSON.stringify(company)).toEqual({ status: "unclear" });
      expect(parseCommitteeQuestion(q)).toBeNull();
    }
  });

  it("a registry with no companies set up sends every company through the resolver (how the picker's fixtures are made)", () => {
    expect(committeeScope("Which Senate Banking members appear in Anthropic's money records?", [])).toEqual({ status: "ok", kind: "needs_resolving", committeeCode: "SSBK", companyName: "Anthropic" });
  });
});
