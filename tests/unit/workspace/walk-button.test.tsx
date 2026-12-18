// @vitest-environment jsdom
// Task 32b: "Walk me through this" on a finished investigation, live and from a shared copy: the five screens open over the
// map from the map's own checked records, with no request, and Escape or "Back to the map" returns to it.
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Workspace, type SavedView } from "@/components/workspace/Workspace";
import { encodeEvent, type StreamEvent } from "@/lib/stream/events";
import { keptEvents } from "@/lib/share/replay";
import { installReactFlowShims } from "../components/rf-shims";

beforeAll(installReactFlowShims);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const ID = "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11";
const live = readFileSync("tests/fixtures/maps/nofakes-live.ndjson", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as StreamEvent);
const SAVED: SavedView = { question: "Who newly lobbied on the NO FAKES Act in 2025?", savedAt: "2026-12-17T20:00:00.000Z", segments: [{ kind: "first", nodeId: null, person: "reporter", events: keptEvents(live) }] };
const dialog = () => screen.getByRole("dialog", { name: "Walk me through this" });
const heading = () => within(dialog()).getByRole("heading", { level: 2 });

describe("Walk me through this", () => {
  it("on a shared copy: opens the five screens from the saved map, sends no request, and goes back to the map", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<Workspace saved={SAVED} />);
    fireEvent.click(screen.getByRole("button", { name: "Walk me through this" }));
    expect(heading().textContent).toBe("S. 1367 (119th Congress)");
    await waitFor(() => expect(document.activeElement).toBe(heading()));
    expect(screen.getByText("How many companies and groups on this map lobbied on it?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "About 5" }));
    expect(heading().textContent).toBe("5 organizations");
    expect(screen.getByText("You guessed about 5. Close: the forms name 5.")).toBeTruthy();
    fireEvent.keyDown(dialog(), { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Walk me through this" })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Walk me through this" })));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("live: offered only once the answer has finished, and its last screen goes back to the map", async () => {
    let finish: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (finish = r))));
    render(<Workspace />);
    expect(screen.queryByRole("button", { name: "Walk me through this" })).toBeNull(); // nothing asked yet
    fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: "Who newly lobbied on the NO FAKES Act in 2025?" } });
    fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
    expect(screen.queryByRole("button", { name: "Walk me through this" })).toBeNull(); // still running
    finish(new Response(live.map(encodeEvent).join(""), { status: 200, headers: { "x-investigation-id": ID } }));
    fireEvent.click(await screen.findByRole("button", { name: "Walk me through this" }));
    fireEvent.click(screen.getAllByRole("button", { name: /^About / })[0]!);
    for (let i = 2; i < 5; i++) fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(heading().textContent).toBe("What the forms don’t say");
    expect(screen.queryByRole("link", { name: "Search the records yourself" })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Back to the map" }).at(-1)!);
    expect(screen.queryByRole("dialog", { name: "Walk me through this" })).toBeNull();
  });

  it("home: before anything is asked, a topic box sends the topic to /learn, where real bills are offered to pick from", () => {
    vi.stubGlobal("fetch", vi.fn());
    render(<Workspace />);
    const box = screen.getByRole("searchbox", { name: "Or type any topic" }) as HTMLInputElement;
    expect(box.name).toBe("topic");
    expect(box.form?.getAttribute("action")).toBe("/learn");
    expect(box.form?.getAttribute("method")).toBe("get");
  });
});
