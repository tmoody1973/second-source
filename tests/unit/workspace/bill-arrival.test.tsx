// @vitest-environment jsdom
// "Show on the map" (spec 2026-12-19, Design 6): /?bill=<id> starts exactly one bill-map run on arrival, sends the bill and its
// question and nothing the model path needs, and swaps the address so a reload opens the saved map instead of running again.
import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Workspace } from "@/components/workspace/Workspace";
import { billQuestion, searchQuestion } from "@/lib/learn/words";
import { encodeEvent, type StreamEvent } from "@/lib/stream/events";
import { installReactFlowShims } from "../components/rf-shims";

beforeAll(installReactFlowShims);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const ID = "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11";
const stream = (events: StreamEvent[], id: string | null = ID) =>
  new Response(events.map(encodeEvent).join(""), { status: 200, headers: id ? { "x-investigation-id": id } : {} });
const MAP: StreamEvent = { type: "statements", target: "map", text: 'n1 = MapNode("client:70592", "organization", "FANUC AMERICA CORPORATION", null, "tentative")\n' };

/** The fetch stub, recording each call's url and body; /api/ask answers with `answer`. */
function stubFetch(answer: () => Response = () => stream([MAP, { type: "done" }])) {
  const calls: { url: string; body: Record<string, unknown> | null }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null });
    return url === "/api/ask" ? answer() : new Response("{}", { status: 404 });
  }));
  return calls;
}
const asks = <C extends { url: string }>(calls: C[]) => calls.filter((c) => c.url === "/api/ask");

describe("the bill question's words", () => {
  it("is the walkthrough's own search question, from the id alone (no title is known on arrival)", () => {
    expect(billQuestion("hr2698-119", 119)).toBe("Who lobbied on H.R. 2698?");
    expect(billQuestion("s1367-118", 119)).toBe("Who lobbied on S. 1367 in the 118th Congress?");
    expect(billQuestion("hr2698-119", 119)).toBe(searchQuestion("H.R. 2698", null, 119, 119));
    // a shape the server will refuse: the question names no bill rather than repeat what was sent
    expect(billQuestion("xyz12-119", 119)).toBe("Who lobbied on this bill?");
    expect(billQuestion(`s${"9".repeat(30)}-119`, 119)).toBe("Who lobbied on this bill?");
  });
});

describe("/?bill= arrival", () => {
  it("sends one first answer with the bill and its question, and nothing the model path needs", async () => {
    window.history.replaceState(null, "", "/?bill=hr2698-119");
    const calls = stubFetch();
    render(<Workspace />);
    await waitFor(() => expect(asks(calls)).toHaveLength(1));
    const body = asks(calls)[0]!.body!;
    expect(Object.keys(body).sort()).toEqual(["bill", "kind", "person", "question"]);
    expect(body).toMatchObject({ kind: "first_answer", bill: "hr2698-119", person: "everyone" });
    expect(body.question).toMatch(/^Who lobbied on H\.R\. 2698( in the 119th Congress)?\?$/);
  });

  it("starts once under StrictMode, across re-renders and a second mount", async () => {
    window.history.replaceState(null, "", "/?bill=hr2698-119");
    const calls = stubFetch();
    const { rerender, unmount } = render(<StrictMode><Workspace /></StrictMode>);
    await waitFor(() => expect(asks(calls)).toHaveLength(1));
    rerender(<StrictMode><Workspace /></StrictMode>);
    unmount();
    render(<Workspace />);
    await new Promise((r) => setTimeout(r, 20));
    expect(asks(calls)).toHaveLength(1);
  });

  it("drops bill from the address when sent, and names the investigation once it starts, so a reload never runs again", async () => {
    window.history.replaceState(null, "", "/?bill=hr2698-119");
    let finish: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (finish = r))));
    render(<Workspace />);
    await waitFor(() => expect(window.location.search).not.toContain("bill="));
    finish(stream([MAP, { type: "done" }]));
    await waitFor(() => expect(window.location.search).toBe(`?i=${ID}`));
  });

  it("i wins over bill; bill wins over q", async () => {
    window.history.replaceState(null, "", `/?i=${ID}&bill=hr2698-119`);
    const calls = stubFetch();
    render(<Workspace />);
    await waitFor(() => expect(calls.some((c) => c.url === `/api/investigations/${ID}`)).toBe(true));
    expect(asks(calls)).toHaveLength(0);
    cleanup();
    window.history.replaceState(null, "", "/?q=Who%20lobbied%20on%20AI%3F&bill=hr2698-119");
    const more = stubFetch();
    render(<Workspace />);
    await waitFor(() => expect(asks(more)).toHaveLength(1));
    expect(asks(more)[0]!.body).toMatchObject({ bill: "hr2698-119" });
  });

  it.each(["S1367-119", "hr2698", "hr-119", `s${"1".repeat(40)}-119`, "hr2698-119;x"])("ignores a bill param of the wrong shape (%s): home, no request", async (bad) => {
    window.history.replaceState(null, "", `/?bill=${encodeURIComponent(bad)}`);
    const calls = stubFetch();
    render(<Workspace />);
    await new Promise((r) => setTimeout(r, 20));
    expect(calls).toHaveLength(0);
    expect(screen.getByText("New to this?")).toBeTruthy();
  });

  // Review fix round 2: Try again after a failed bill map sends the bill again, never the question down the model path.
  it.each<[string, StreamEvent]>([
    ["could not check", { type: "could_not_check", source: "congress" }],
    ["an error", { type: "error", message: "The answer could not be completed. Try again." }],
  ])("Try again after %s resends the bill with the same question", async (_, e) => {
    window.history.replaceState(null, "", "/?bill=hr2698-119");
    const calls = stubFetch(() => stream([e, { type: "done" }], null));
    render(<Workspace />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(asks(calls)).toHaveLength(2));
    const [first, again] = asks(calls).map((c) => c.body!);
    expect(Object.keys(again!).sort()).toEqual(["bill", "kind", "person", "question"]);
    expect(again).toEqual(first);
  });

  it("Try again after a typed question sends no bill (unchanged)", async () => {
    const calls = stubFetch(() => stream([{ type: "could_not_check", source: "lda" }, { type: "done" }], null));
    render(<Workspace />);
    fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: "Who lobbied on AI?" } });
    fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(asks(calls)).toHaveLength(2));
    expect(asks(calls)[1]!.body).toEqual({ kind: "first_answer", person: "everyone", question: "Who lobbied on AI?" });
  });

  it.each<[string, StreamEvent]>([
    ["a refusal", { type: "error", message: "That bill number cannot be opened here." }],
    ["the limit", { type: "limit", reason: "person_cap", message: "You have used today's answers." }],
  ])("shows %s through the usual notices", async (_, e) => {
    window.history.replaceState(null, "", "/?bill=s0-119");
    stubFetch(() => stream([e, { type: "done" }], null));
    render(<Workspace />);
    expect(await screen.findByText(e.type === "error" || e.type === "limit" ? e.message : "")).toBeTruthy();
  });
});
