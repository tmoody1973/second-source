import { describe, expect, it } from "vitest";
import { actQuery, pickQuestion } from "@/lib/bills/detect";

describe("actQuery: does the question name an act or a topic instead of a bill number?", () => {
  it.each([
    ["show me who lobbied for the chips acts", "the chips acts"],
    ["who lobbied on the Inflation Reduction Act", "the Inflation Reduction Act"],
    ["Who lobbied on the Inflation Reduction Act?", "the Inflation Reduction Act"],
    ["insulin prices", "insulin prices"],
    ["CHIPS Act", "CHIPS Act"],
    ["who lobbied about the infrastructure law", "the infrastructure law"],
    ["lobbying on the TikTok ban bill", "the TikTok ban bill"],
    ["Who lobbied on the NO FAKES Act in 2024?", "the NO FAKES Act in 2024"],
    ["AI voice cloning", "AI voice cloning"],
    ["who lobbied on insulin prices", "insulin prices"],
  ])("%s → searches %s", (q, phrase) => {
    expect(actQuery(q)).toEqual({ phrase });
  });

  it.each([
    "Who lobbied on S. 1367?",
    "Who lobbied on the NO FAKES Act (S. 1367)?",
    "show me lobbying on H.R. 4346 in the 117th Congress",
    "Who lobbies for Anthropic?",
    "Anthropic",
    "OpenAI",
    "Sen. Maria Cantwell",
    "Which firms did Microsoft hire in 2024?",
    "Who newly lobbied on the NO FAKES Act in 2025?",
    "What did the CHIPS Act fund?",
    "",
    "   ",
  ])("%s → the question goes as typed", (q) => {
    expect(actQuery(q)).toBeNull();
  });
});

describe("pickQuestion: the question asked once a bill is picked", () => {
  it("names the bill and its own Congress, and says lobbied on", () => {
    expect(pickQuestion({ label: "H.R. 4346", congress: 117 })).toBe("Who lobbied on H.R. 4346 in the 117th Congress?");
    expect(pickQuestion({ label: "S. 1367", congress: 119 })).toBe("Who lobbied on S. 1367 in the 119th Congress?");
  });
});
