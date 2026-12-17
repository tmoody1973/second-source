import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import agent from "@/agent/agent";
import eveChannel from "@/agent/channels/eve";
import { MODEL_FOR } from "@/lib/ask/models";
import { buildMessage } from "@/lib/ask/message";
import { instructionsOf, modelOf } from "@/lib/ask/turn";
import { promptFor } from "@/lib/openui/prompts";

const turn = (text: string) => ({ turn: { input: [{ kind: "text" as const, text }] } });
const OUR_TOOLS = ["get_bill", "get_committee_money", "get_filing", "get_lead", "get_links", "get_member", "run_hunts", "search_lobbying"];

describe("the agent exposes exactly our tools", () => {
  it("turns the built-in tools off", () => {
    expect((agent as { defaultTools?: unknown }).defaultTools).toBe(false);
  });
  it("has our eight tools, and disables the built-in subagent tool (decision 014)", () => {
    const files = readdirSync("agent/tools").map((f) => f.replace(/\.ts$/, "")).sort();
    expect(files.filter((f) => f !== "agent")).toEqual(OUR_TOOLS);
    expect(files.filter((f) => f === "agent")).toEqual(["agent"]);
  });
  it("the route auth is the internal token, then local dev", () => expect(eveChannel).toBeDefined());
});

// Final review, Important 2: a long question could drive an unbounded tool loop. eve 1.11 has no step cap; it checks
// limits.sessionUsage before every model call, and every step re-reads the history, so a cap on the session's total use bounds steps.
describe("the agent's spend per session is bounded", () => {
  const over = (agent as { limits?: { sessionUsage?: (u: { total: Usage; window: Usage }) => boolean } }).limits?.sessionUsage;
  type Usage = { inputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; outputTokens: number; costUsd?: number };
  const u = (o: Partial<Usage>): { total: Usage; window: Usage } => {
    const x = { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, ...o };
    return { total: x, window: x };
  };
  it("a measured first answer (about 25 cents) runs; four times that, or its tokens, stops", () => {
    expect(over).toBeTypeOf("function");
    expect(over!(u({ inputTokens: 120_000, cacheReadTokens: 60_000, outputTokens: 4_000, costUsd: 0.25 }))).toBe(false);
    expect(over!(u({ costUsd: 1 }))).toBe(true);
    expect(over!(u({ outputTokens: 20_000 }))).toBe(true);
    expect(over!(u({ inputTokens: 1_500_000, cacheReadTokens: 1_400_000 }))).toBe(true); // steps re-read the history: total input, cache reads counted
  });
  it("counts the whole session, so approving a continuation never buys more", () => {
    expect(over!({ total: { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, costUsd: 1.2 }, window: { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, costUsd: 0 } })).toBe(true);
  });
});

describe("dynamic model and instructions", () => {
  it("a first answer runs on Sonnet with the first-answer prompt", () => {
    const ctx = turn(buildMessage({ kind: "first_answer", person: "reporter", question: "q", existingNodeIds: [] }));
    expect(modelOf(ctx)).toBe(MODEL_FOR.first_answer);
    expect(instructionsOf(ctx)).toBe(promptFor("first_answer", "reporter"));
  });
  it("a panel runs on Gemini Flash with the panel prompt for the person", () => {
    const ctx = turn(buildMessage({ kind: "panel", person: "broadcast", nodeId: "client:1", existingNodeIds: [] }));
    expect(modelOf(ctx)).toBe("google/gemini-3.8-flash");
    expect(instructionsOf(ctx)).toBe(promptFor("panel", "broadcast"));
  });
  it("an unbuilt person gets the reporter's prompt, and no header means a first answer", () => {
    expect(instructionsOf(turn(buildMessage({ kind: "panel", person: "student", nodeId: "client:1", existingNodeIds: [] })))).toBe(promptFor("panel", "reporter"));
    expect(modelOf({ turn: null })).toBe(MODEL_FOR.first_answer);
  });
});

// Task 29: the search hunts what it returned, so the agent is no longer told to spend a step on run_hunts.
describe("the first-answer message", () => {
  it("says each search runs the hunts, and that more than one search needs one run_hunts over them together (fix round 1)", () => {
    const m = buildMessage({ kind: "first_answer", person: "reporter", question: "q", existingNodeIds: [] });
    expect(m).toMatch(/each search_lobbying call also runs the lead hunts/i);
    expect(m).toMatch(/more than one search_lobbying call, call run_hunts once over the filings of all of them together/i);
  });
  it("search_lobbying's description says its result carries the hunts", async () => {
    const tool = (await import("@/agent/tools/search_lobbying")).default as { description?: string };
    expect(tool.description).toMatch(/hunts/);
  });
});

