// @vitest-environment jsdom
// Task 29: the side panel while an answer streams, once it has finished with no panel, and when it failed. Before this, it said
// "The panel for this answer is on its way." in all three, forever.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Workspace } from "@/components/workspace/Workspace";
import { encodeEvent, type StreamEvent } from "@/lib/stream/events";
import { installReactFlowShims } from "../components/rf-shims";
import { expectNoAxeViolations } from "../components/evidence/helpers";

beforeAll(installReactFlowShims);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ID = "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11";
const QUESTION = "Who lobbied on S. 1367 this year?";
const MAP = [
  'root = MapCanvas([n1, n2], [])',
  'n1 = MapNode("registrant:76855", "lobbying_firm", "DLA PIPER LLP (US)", null, "tentative")',
  'n2 = MapNode("client:70592", "organization", "FANUC AMERICA CORPORATION", null, "tentative")',
];

/** A response that sends `events`, then stays open until `close` is called (or at once when `open` is false). */
function streamed(events: StreamEvent[], open = false) {
  let close: () => void = () => undefined;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const e of events) c.enqueue(new TextEncoder().encode(encodeEvent(e)));
      if (!open) c.close();
      else close = () => c.close();
    },
  });
  return { res: new Response(body, { status: 200, headers: { "x-investigation-id": ID } }), close: () => close() };
}

const ask = () => {
  fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: QUESTION } });
  fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
};
const side = () => within(screen.getByRole("complementary", { name: "Side panel" }));

describe("the side panel while the first answer streams", () => {
  it("shows the question and what is really happening, from the stream's own activity; never 'on its way'", async () => {
    const s = streamed(
      [
        { type: "activity", atMs: 300, id: "model:1", step: "model", state: "done" },
        { type: "activity", atMs: 1600, id: "c1", step: "search_lobbying", state: "running", source: "lda" },
      ],
      true,
    );
    vi.stubGlobal("fetch", vi.fn(async () => s.res));
    const { container } = render(<Workspace />);
    ask();
    await waitFor(() => expect(side().getByText("Searching lobbying filings · Senate LDA")).toBeTruthy());
    expect(side().getByText(/Working on it/)).toBeTruthy();
    expect(side().getByText(QUESTION)).toBeTruthy();
    expect(side().getByText("Read the question")).toBeTruthy();
    expect(side().getByText("Draw the map")).toBeTruthy();
    expect(screen.queryByText(/on its way/)).toBeNull();
    const list = side().getByRole("list", { name: "What has happened so far" });
    expect(list.getAttribute("aria-live")).toBe("polite");
    await expectNoAxeViolations(container);
    s.close();
  });
});

describe("error notices (fix round 1)", () => {
  // T30a: each error carries its own request's key, so every Try again resends the request behind its own error, never another.
  it("each error has its own Try again, for the request behind it", async () => {
    const { PanelNotices } = await import("@/components/workspace/Notices");
    render(<PanelNotices subject="x" notices={[{ channel: "panel", event: { type: "error", message: "First failed." }, retry: "error:a" }, { channel: "panel", event: { type: "error", message: "Second failed." }, retry: "error:b" }]} />);
    expect(screen.getAllByRole("button", { name: "Try again" })).toHaveLength(2);
    expect(within(screen.getByText("Second failed.").closest("[role=alert]") as HTMLElement).getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

describe("live answers paused (fix 6c)", () => {
  it("says so in the app's words, with the saved examples as links and no Try again", async () => {
    const { PanelNotices } = await import("@/components/workspace/Notices");
    const { container } = render(<PanelNotices subject="x" notices={[{ channel: "panel", event: { type: "model_paused" } }]} />);
    expect(screen.getByText("Live answers are paused. Open a saved example below.")).toBeTruthy();
    const links = within(screen.getByRole("list", { name: /Live answers are paused/ })).getAllByRole("link");
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((a) => /^\/s\/[\w-]+$/.test(a.getAttribute("href") ?? ""))).toBe(true);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.queryByText(/could not be completed/)).toBeNull();
    await expectNoAxeViolations(container);
  });
});

describe("the side panel once the answer has finished", () => {
  it("with no panel: says what the map shows and to select a box, and collapses the list to one line", async () => {
    const s = streamed([
      { type: "activity", atMs: 4700, id: "c1", step: "search_lobbying", state: "done", source: "lda", count: 41 },
      ...MAP.map((text): StreamEvent => ({ type: "statements", target: "map", text })),
      { type: "done", timings: { firstStatementsMs: 9000, totalMs: 20_000 } },
    ]);
    vi.stubGlobal("fetch", vi.fn(async () => s.res));
    render(<Workspace />);
    ask();
    await waitFor(() => expect(side().getByText("The map shows 2 boxes from the filings. Select a box to see its filings.")).toBeTruthy());
    expect(side().getByText(/^Checked 41 filings in (?:under 1|\d+) s · see how$/)).toBeTruthy();
    expect(screen.queryByText(/on its way/)).toBeNull();
    expect(side().queryByText(/Working on it/)).toBeNull();
  });

  it("when it failed: shows the error with Try again, which asks the same question again", async () => {
    const fetchMock = vi.fn(async () => streamed([{ type: "error", message: "The answer could not be completed. Try again." }, { type: "done" }]).res);
    vi.stubGlobal("fetch", fetchMock);
    render(<Workspace />);
    ask();
    await waitFor(() => expect(side().getByText("The answer could not be completed. Try again.")).toBeTruthy());
    expect(screen.queryByText(/on its way/)).toBeNull();
    expect(side().getByText(/^Stopped after (?:under 1|\d+) s · see what ran$/)).toBeTruthy();
    fireEvent.click(side().getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const body = JSON.parse(String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body));
    expect(body).toMatchObject({ kind: "first_answer", question: QUESTION });
  });
});

// T30a: while a picked box's panel is on its way, the side panel shows its shape, never a blank column.
describe("the side panel while a box's panel is built", () => {
  it("says which box and shows a skeleton that screen readers skip", async () => {
    const first = streamed([...MAP.map((text): StreamEvent => ({ type: "statements", target: "map", text })), { type: "done" }]);
    const fetchMock = vi.fn(async (url: string) => (url === "/api/ask" && fetchMock.mock.calls.length === 1 ? first.res : streamed([], true).res));
    vi.stubGlobal("fetch", fetchMock);
    render(<Workspace />);
    ask();
    await waitFor(() => expect(screen.getByRole("button", { name: /^DLA PIPER/ })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /^DLA PIPER/ }));
    await waitFor(() => expect(side().getByText("Building the panel for DLA PIPER LLP (US).")).toBeTruthy());
    const skeleton = side().getByTestId("panel-skeleton");
    expect(skeleton.getAttribute("aria-hidden")).toBe("true");
    expect(skeleton.className).toContain("motion-safe:animate-pulse");
  });
});
