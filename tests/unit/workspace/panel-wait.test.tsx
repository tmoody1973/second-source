// @vitest-environment jsdom
// "lda.gov asked us to wait N s" in a panel's loading state: the seconds the source sent, kept only while the panel is empty.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { emptyPhase, PanelEmpty } from "@/components/workspace/Workspace";
import { applyEvent, channelOf, initialState, startPanel } from "@/lib/workspace/investigation";
import { replay, keptEvents } from "@/lib/share/replay";
import type { StreamEvent } from "@/lib/stream/events";

afterEach(cleanup);

const WAIT: StreamEvent = { type: "source_wait", source: "lda", waitSec: 38 };
const panelText = (text: string): StreamEvent => ({ type: "statements", target: "panel", text });
const waiting = () => ({ ...applyEvent(initialState(), WAIT), pending: { tap: 0, panel: 1 }, investigationId: "i" });

describe("the stored wait", () => {
  it("is set by the event, never a notice, and starts empty", () => {
    expect(initialState().panelWaitSec).toBeNull();
    const s = applyEvent(initialState(), WAIT);
    expect(s.panelWaitSec).toBe(38);
    expect(s.notices).toEqual([]);
    expect(channelOf(WAIT)).toBe("panel");
  });
  it("a longer or newer wait replaces it", () => {
    expect(applyEvent(applyEvent(initialState(), WAIT), { ...WAIT, waitSec: 12 }).panelWaitSec).toBe(12);
  });
  it.each([
    ["the panel's first statement", panelText('panel = Panel("A", [])')],
    ["done", { type: "done" } as StreamEvent],
    ["an error", { type: "error", message: "x" } as StreamEvent],
  ])("is cleared by %s", (_n, e) => {
    expect(applyEvent(applyEvent(initialState(), WAIT), e).panelWaitSec).toBeNull();
  });
  it("is cleared when a new panel is asked for (the selection changes)", () => {
    expect(startPanel(applyEvent(initialState(), WAIT), "reporter").panelWaitSec).toBeNull();
  });
  it("a map statement does not clear it", () => {
    expect(applyEvent(applyEvent(initialState(), WAIT), { type: "statements", target: "map", text: "x" }).panelWaitSec).toBe(38);
  });
});

describe("the loading state", () => {
  it("says what lda.gov asked, under the building line, as a status", () => {
    render(<PanelEmpty phase={emptyPhase(waiting(), "FANUC", null)} />);
    expect(screen.getByText("Building the panel for FANUC.")).toBeTruthy();
    const line = screen.getByText("lda.gov asked us to wait 38 s. The panel fills in when it answers.");
    expect(line.closest("[role=status]")).toBeTruthy();
  });
  it("says nothing when no wait was sent", () => {
    render(<PanelEmpty phase={emptyPhase({ ...initialState(), pending: { tap: 0, panel: 1 }, investigationId: "i" }, "FANUC", null)} />);
    expect(screen.queryByText(/lda\.gov asked us to wait/)).toBeNull();
  });
  it("says nothing once the panel is no longer pending", () => {
    const s = { ...waiting(), pending: { tap: 0, panel: 0 } };
    render(<PanelEmpty phase={emptyPhase(s, "FANUC", 3)} />);
    expect(screen.queryByText(/lda\.gov asked us to wait/)).toBeNull();
  });
});

describe("a saved copy", () => {
  it("never carries a wait, even if one was in its events", () => {
    const seg = { kind: "panel" as const, nodeId: "client:1", person: "reporter" as const, events: [WAIT] };
    expect(replay([seg]).panelWaitSec).toBeNull();
    expect(keptEvents([WAIT])).toEqual([]); // and it is not saved at all
  });
});
