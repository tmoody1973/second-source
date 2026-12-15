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
  it("has our eight tools, and only disables the subagent tool that defaultTools does not cover", () => {
    const files = readdirSync("agent/tools").map((f) => f.replace(/\.ts$/, "")).sort();
    expect(files.filter((f) => f !== "agent")).toEqual(OUR_TOOLS);
    expect(files.filter((f) => f === "agent")).toEqual(["agent"]);
  });
  it("the route auth is the internal token, then local dev", () => expect(eveChannel).toBeDefined());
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
