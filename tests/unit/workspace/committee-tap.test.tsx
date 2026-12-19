// @vitest-environment jsdom
// The committee board in the workspace (Task 8, decision 063), served the server's own recorded streams
// (tests/fixtures/streams/committee-*.ndjson, kept equal to the runner's output by tests/unit/ask/committee-fixtures.test.ts):
// the PAC question's yes and no go back to the server through the board session and the run resumes; a committee or member
// box press never calls /api/tap (the model's branch); a saved copy replays with no request and words for a reader who did not
// answer, never "you".
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Workspace, type SavedView } from "@/components/workspace/Workspace";
import { decodeEvents, type StreamEvent } from "@/lib/stream/events";
import { keptEvents, type Segment } from "@/lib/share/replay";
import { MAX_SHARE_BYTES } from "@/lib/share/store";
import { installReactFlowShims } from "../components/rf-shims";

beforeAll(installReactFlowShims);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const ID = "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11";
const QUESTION = "Which Senate Banking members appear in Anthropic's money records?";
const text = (name: string) => readFileSync(`tests/fixtures/streams/committee-${name}-ssbk.ndjson`, "utf8");
const events = (name: string): StreamEvent[] => decodeEvents(text(name), "").events;
type Call = { url: string; body: Record<string, unknown> };

function serve() {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    calls.push({ url, body });
    const name = body.kind === "first_answer" ? "first" : body.pacAnswer === "yes" ? "yes" : body.pacAnswer === "no" ? "no" : "first";
    return new Response(text(name), { status: 200, headers: { "x-investigation-id": ID } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

async function asked() {
  const calls = serve();
  const view = render(<Workspace />);
  fireEvent.change(screen.getByRole("combobox", { name: "Viewing as" }), { target: { value: "reporter" } });
  fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: QUESTION } });
  fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
  await waitFor(() => expect(screen.getByRole("button", { name: "Yes" })).toBeTruthy(), { timeout: 5000 });
  return { calls, view };
}
const box = (container: HTMLElement, id: string) => container.querySelector(`[data-node-id="${id}"]`) as HTMLElement | null;

describe("the committee board's PAC question, live", { timeout: 20_000 }, () => {
  it("draws the map with no PAC box and asks; yes sends the answer with the committee box, and the board comes back answered", async () => {
    const { calls, view } = await asked();
    expect(box(view.container, "committee:SSBK")).toBeTruthy();
    expect(box(view.container, "fec_committee:C00946111")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(box(view.container, "fec_committee:C00946111")).toBeTruthy(), { timeout: 5000 }); // the map draws after the board: slow under a loaded suite
    expect(calls.at(-1)).toEqual({ url: "/api/ask", body: { kind: "panel", person: "reporter", investigationId: ID, nodeId: "committee:SSBK", pacAnswer: "yes" } });
    expect(screen.queryByRole("button", { name: "Yes" })).toBeNull(); // answered: no control left
    expect(calls.some((c) => c.url === "/api/tap")).toBe(false);
  });

  it("no: the board comes back not confirmed, and no PAC box is drawn", async () => {
    const { calls, view } = await asked();
    fireEvent.click(screen.getByRole("button", { name: "No" }));
    await waitFor(() => expect(calls.at(-1)?.body.pacAnswer).toBe("no"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "No" })).toBeNull());
    expect(box(view.container, "fec_committee:C00946111")).toBeNull();
  });

  it("pressing the committee box after an answer sends that answer, so the person is never asked twice; no /api/tap", async () => {
    const { calls, view } = await asked();
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(box(view.container, "fec_committee:C00946111")).toBeTruthy(), { timeout: 5000 }); // the map draws after the board: slow under a loaded suite
    fireEvent.click(box(view.container, "committee:SSBK")!);
    await waitFor(() => expect(calls.length).toBe(3));
    expect(calls[2]!.body).toMatchObject({ kind: "panel", nodeId: "committee:SSBK", pacAnswer: "yes" });
    expect(calls.some((c) => c.url === "/api/tap")).toBe(false);
  });

  it("a member box opens its panel request only: no /api/tap, so no model call, and no Go deeper", async () => {
    const { calls, view } = await asked();
    const member = view.container.querySelector('[data-node-id^="member:"]') as HTMLElement;
    fireEvent.click(member);
    await waitFor(() => expect(calls.length).toBe(2));
    expect(calls[1]).toMatchObject({ url: "/api/ask", body: { kind: "panel", nodeId: member.getAttribute("data-node-id") } });
    expect(calls[1]!.body.pacAnswer).toBeUndefined();
    expect(screen.queryByRole("button", { name: "Go deeper" })).toBeNull();
  });
});

describe("a saved committee board", () => {
  // As the handler saves them (lib/share/log.ts): live-only events (done) dropped, the PAC answer and the map note kept.
  const segments = (answer: "first" | "yes" | "no"): Segment[] => [
    { kind: "first", nodeId: null, person: "reporter", events: keptEvents(events("first")) },
    ...(answer === "first" ? [] : [{ kind: "panel" as const, nodeId: "committee:SSBK", person: "reporter" as const, events: keptEvents(events(answer)) }]),
  ];
  const view = (answer: "first" | "yes" | "no"): SavedView => ({ question: QUESTION, savedAt: "2026-12-18T20:00:00.000Z", segments: segments(answer) });

  it.each(["first", "yes", "no"] as const)("replays with no request, no Yes or No control, and words for a reader who did not answer (%s)", (answer) => {
    const fetchMock = vi.fn(() => { throw new Error("a saved copy makes no request"); });
    vi.stubGlobal("fetch", fetchMock);
    render(<Workspace saved={view(answer)} />);
    const panel = within(screen.getByRole("complementary", { name: "Side panel" }));
    expect(panel.queryByRole("button", { name: "Yes" })).toBeNull();
    expect(panel.queryByRole("button", { name: "No" })).toBeNull();
    const words = screen.getByRole("complementary", { name: "Side panel" }).textContent ?? "";
    expect(words).toMatch(/person who saved this|before this was saved/);
    expect(words).not.toMatch(/\byou (said|answered)\b|Waiting for you|until you confirm/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the PAC answer in the saved log, so a reload knows it", () => {
    expect(keptEvents(events("yes")).filter((e) => e.type === "committee_confirm")).toEqual([expect.objectContaining({ answer: "yes" })]);
  });

  it("fits a share: the whole saved log of a 4-member recorded board is far under MAX_SHARE_BYTES", () => {
    const bytes = Buffer.byteLength(JSON.stringify(segments("yes")), "utf8");
    expect(bytes).toBeLessThan(MAX_SHARE_BYTES / 10);
  });
});
