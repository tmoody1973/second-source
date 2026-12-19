// @vitest-environment jsdom
// The employer picker in the workspace (Task 11, decision 066), served the server's own streams for a company not set up
// (committee-employers-ssbk and committee-picked-ssbk, kept equal to the runner's output by tests/unit/ask/committee-fixtures.test.ts).
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Workspace } from "@/components/workspace/Workspace";
import { installReactFlowShims } from "../components/rf-shims";
import type { StreamEvent } from "@/lib/stream/events";

beforeAll(installReactFlowShims);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const ID = "7b1e4c20-9a3d-4f6e-8b5c-2d0a9e1f3c47";
const QUESTION = "Which Senate Banking members appear in Anthropic's money records?";
const text = (name: string) => readFileSync(`tests/fixtures/streams/committee-${name}-ssbk.ndjson`, "utf8");

describe("the employer picker, live", () => {
  it("shows the spellings with no board; Build sends exactly the ticked set in the same investigation and the board is drawn", async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      bodies.push(body);
      return new Response(text(body.employers ? "picked" : "employers"), { status: 200, headers: { "x-investigation-id": ID } });
    }));
    render(<Workspace />);
    fireEvent.change(screen.getByRole("combobox", { name: "Viewing as" }), { target: { value: "reporter" } });
    fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: QUESTION } });
    fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
    await waitFor(() => expect(screen.getByRole("group", { name: "Which employer spellings count as Anthropic?" })).toBeTruthy());
    expect(screen.queryByRole("region", { name: /^Committee board:/ })).toBeNull();
    expect(screen.queryByText(/Nothing was drawn on the map/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Walk me through this" })).toBeNull(); // nothing to walk through before a board
    fireEvent.click(screen.getByRole("checkbox", { name: "ANTHROPIC PBC" }));
    fireEvent.click(screen.getByRole("button", { name: "Build the board" }));
    await waitFor(() => expect(screen.getByRole("region", { name: /^Committee board:/ })).toBeTruthy());
    expect(bodies.at(-1)).toEqual({ kind: "first_answer", person: "reporter", question: QUESTION, investigationId: ID, employers: ["ANTHROPIC", "ANTHROPIC PBC"] });
    expect(screen.getByText("The board below counts gifts filed under ANTHROPIC and ANTHROPIC PBC, the spellings picked here.")).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("button", { name: "Walk me through this" })).toBeTruthy());
  });

  it("the board's client question: Count the ticked records sends the lda.gov ids on the committee box, and the board says the answer", async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      bodies.push(body);
      const name = body.clients ? "clients" : body.employers ? "picked" : "employers";
      return new Response(text(name), { status: 200, headers: { "x-investigation-id": ID } });
    }));
    render(<Workspace />);
    fireEvent.change(screen.getByRole("combobox", { name: "Viewing as" }), { target: { value: "reporter" } });
    fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: QUESTION } });
    fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
    await waitFor(() => expect(screen.getByRole("button", { name: "Build the board" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Build the board" }));
    const group = await screen.findByRole("group", { name: "Which lobbying client records count as Anthropic?" }, { timeout: 5000 });
    fireEvent.click(within(group).getByRole("checkbox", { name: "ANTHROPIC, PBC" }));
    fireEvent.click(screen.getByRole("button", { name: "Count the ticked records" }));
    await waitFor(() => expect(screen.getByText(/A person confirmed ANTHROPIC, PBC as Anthropic/)).toBeTruthy(), { timeout: 5000 });
    expect(bodies.at(-1)).toEqual({ kind: "panel", person: "reporter", investigationId: ID, nodeId: "committee:SSBK", clients: [72378] });
  });
});

describe("a shared copy of an investigation that stopped at the picker", () => {
  it("says no spellings were picked, never that nothing was drawn, and shows no picker", () => {
    const events = text("employers").trim().split("\n").map((l) => JSON.parse(l) as StreamEvent).filter((e) => e.type !== "done");
    render(<Workspace saved={{ question: QUESTION, savedAt: "2026-12-19T15:00:00.000Z", segments: [{ kind: "first", nodeId: null, person: "reporter", events }] }} />);
    expect(screen.getByText("No employer spellings were picked when this was saved, so no board was built.")).toBeTruthy();
    expect(screen.queryByText(/Nothing was drawn on the map/)).toBeNull();
    expect(screen.queryByRole("group", { name: /employer spellings/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Walk me through this" })).toBeNull();
  });
});
