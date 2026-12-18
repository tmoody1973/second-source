// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Workspace, type SavedView } from "@/components/workspace/Workspace";
import { encodeEvent, type StreamEvent } from "@/lib/stream/events";
import type { Segment } from "@/lib/share/replay";
import { installReactFlowShims } from "../components/rf-shims";
import { expectNoAxeViolations } from "../components/evidence/helpers";

beforeAll(installReactFlowShims);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const ID = "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11";
const map = (text: string): StreamEvent => ({ type: "statements", target: "map", text: `${text}\n` });
const panel = (text: string): StreamEvent => ({ type: "statements", target: "panel", text: `${text}\n` });
const N1 = 'n1 = MapNode("client:70592", "organization", "FANUC AMERICA CORPORATION", null, "tentative")';
const N2 = 'n2 = MapNode("registrant:76855", "lobbying_firm", "DLA PIPER LLP (US)", null, "tentative")';
const SEGMENTS: Segment[] = [
  { kind: "first", nodeId: null, person: "reporter", events: [map(N1), map(N2), panel('root = Panel("First answer", [t])'), panel('t = TextBlock("The overview.")')] },
  { kind: "panel", nodeId: "client:70592", person: "reporter", events: [panel('root = Panel("FANUC", [t, c])'), panel('t = TextBlock("Fanuc panel.")'), panel('c = CouldNotCheck("lda")')] },
];
const SAVED: SavedView = { question: "Who lobbied on AI?", savedAt: "2026-12-17T20:00:00.000Z", segments: SEGMENTS };

describe("a shared link replays the saved copy (shares wave)", () => {
  it("draws the saved map and the last panel, says when it was saved, and sends no request at all", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<Workspace saved={SAVED} />);
    expect(screen.getByText("Saved Dec 17, 2026")).toBeTruthy();
    expect(screen.getByText("Who lobbied on AI?")).toBeTruthy();
    expect(screen.getByText("Fanuc panel.")).toBeTruthy();
    expect(container.querySelector('[data-node-id="registrant:76855"]')).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: /Ask a question/ })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull(); // no person switch: a new panel would be a live call
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Go deeper" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("link", { name: "Ask your own question" }).getAttribute("href")).toBe("/");
    fireEvent.click(screen.getByRole("button", { name: "Show the code" }));
    expect(screen.getByRole("region", { name: "The code" }).textContent).toContain("Fanuc panel.");
    await expectNoAxeViolations(container);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("picking a box shows the panel saved for it, or says the link holds none; still no request", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<Workspace saved={SAVED} />);
    fireEvent.click(container.querySelector('[data-node-id="registrant:76855"]') as HTMLElement);
    expect(screen.getByText(/This saved link holds no panel for DLA PIPER LLP \(US\)/)).toBeTruthy();
    fireEvent.click(container.querySelector('[data-node-id="client:70592"]') as HTMLElement);
    expect(screen.queryByText(/holds no panel/)).toBeNull();
    expect(screen.getByText("Fanuc panel.")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("a shared link shows the web results that were saved with it (Task 27)", () => {
  const hit = { title: "Fanuc hires a lobbying firm", url: "https://example.org/fanuc", domain: "example.org", date: "2026-11-17", id: "r1" };
  const reply = { status: "ok", subject: "FANUC AMERICA CORPORATION", query: "News article reporting on lobbying by FANUC AMERICA CORPORATION", results: [hit], ran: { tool: "Exa", viaMonid: true, ms: 3600, costUsd: 0.004, ok: true }, savedAt: null };
  const withWeb: Segment[] = [SEGMENTS[0]!, { ...SEGMENTS[1]!, web: [{ type: "web_reply", tool: "web_coverage", args: { nodeId: "client:70592" }, reply, at: "2026-12-17T20:05:00.000Z" }] }];

  it("Has this been reported? answers from the saved copy, says it is a saved search, and sends no request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<Workspace saved={{ ...SAVED, segments: withWeb }} />);
    fireEvent.click(screen.getByRole("tab", { name: /Outside the filings/ }));
    fireEvent.click(screen.getByRole("button", { name: "Has this been reported?" }));
    await waitFor(() => expect(screen.getByRole("link", { name: /Fanuc hires a lobbying firm/ })).toBeTruthy());
    expect(screen.getByText(/searched Dec 17, 2026 at 3:05 p.m. Eastern, a saved search, no new call/)).toBeTruthy(); // the day too (Task 28)
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a link with no saved web results shows no web section", () => {
    vi.stubGlobal("fetch", vi.fn());
    render(<Workspace saved={SAVED} />);
    expect(screen.queryByRole("button", { name: "Has this been reported?" })).toBeNull();
  });
});

const stream = (events: StreamEvent[]) => new Response([...events, { type: "done" } as StreamEvent].map(encodeEvent).join(""), { status: 200, headers: { "x-investigation-id": ID } });

describe("the live workspace keeps its investigation in the address, and shares it", () => {
  it("after a first answer the address names the investigation, and Share makes a link that can be copied or deleted", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        if (url === "/api/ask") return stream(SEGMENTS[0]!.events as StreamEvent[]);
        if (url === "/api/share") return new Response(JSON.stringify({ id: "AbCdEfGhIjKlMnOpQrStUv", path: "/s/AbCdEfGhIjKlMnOpQrStUv" }), { status: 201 });
        if (url.startsWith("/api/share/")) return new Response(null, { status: 204 });
        return new Response("{}", { status: 404 });
      }),
    );
    const { container } = render(<Workspace />);
    fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: "Who lobbied on AI?" } });
    fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
    await waitFor(() => expect(screen.getByText("The overview.")).toBeTruthy());
    expect(window.location.search).toBe(`?i=${ID}`);
    const share = screen.getByRole("button", { name: "Share" });
    await waitFor(() => expect((share as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(share);
    const box = await screen.findByRole("textbox", { name: "Link to this investigation as it is now" });
    expect((box as HTMLInputElement).value).toBe(`${window.location.origin}/s/AbCdEfGhIjKlMnOpQrStUv`);
    expect(JSON.parse(String(calls.find((c) => c.url === "/api/share")?.init?.body))).toEqual({ investigationId: ID });
    await expectNoAxeViolations(container);
    fireEvent.click(screen.getByRole("button", { name: "Delete link" }));
    await waitFor(() => expect(screen.getByText("Link deleted. It opens nothing now.")).toBeTruthy());
    expect(calls.find((c) => c.url === "/api/share/AbCdEfGhIjKlMnOpQrStUv")?.init?.method).toBe("DELETE");
  });

  it("a reload draws the owner's saved investigation again from the server's log, with no model call", async () => {
    window.history.replaceState(null, "", `/?i=${ID}`);
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        return new Response(JSON.stringify({ question: "Who lobbied on AI?", segments: SEGMENTS }), { status: 200 });
      }),
    );
    render(<Workspace />);
    await waitFor(() => expect(screen.getByText("Fanuc panel.")).toBeTruthy());
    expect(urls).toEqual([`/api/investigations/${ID}`]);
    expect((screen.getByRole("textbox", { name: /Ask a question/ }) as HTMLInputElement).value).toBe("Who lobbied on AI?");
    expect(screen.getByRole("button", { name: "Share" })).toBeTruthy(); // the owner's live workspace, not a copy
    expect(screen.getByRole("button", { name: "Go deeper" })).toBeTruthy();
  });

  it("an address naming someone else's investigation starts fresh and drops the id", async () => {
    window.history.replaceState(null, "", `/?i=${ID}`);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "No such investigation." }), { status: 404 })));
    render(<Workspace />);
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(screen.getByText("New to this?")).toBeTruthy();
  });
});
