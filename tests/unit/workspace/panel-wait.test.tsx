// @vitest-environment jsdom
// "lda.gov asked us to wait N s" in a panel's loading state: the seconds the source sent, kept only while the panel is empty.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { emptyPhase, PanelEmpty } from "@/components/workspace/Workspace";
import { applyEvent, channelOf, initialState, startPanel } from "@/lib/workspace/investigation";
import { replay, keptEvents } from "@/lib/share/replay";
import type { StreamEvent } from "@/lib/stream/events";

afterEach(cleanup);

const WAIT: StreamEvent = { type: "source_wait", source: "lda", asked: true, waitSec: 38 };
const LIMITING: StreamEvent = { type: "source_wait", source: "lda", asked: false };
const panelText = (text: string): StreamEvent => ({ type: "statements", target: "panel", text });
const waiting = (e: StreamEvent = WAIT) => ({ ...applyEvent(initialState(), e), pending: { tap: 0, panel: 1 }, investigationId: "i" });

describe("the stored wait", () => {
  it("is set by the event, never a notice, and starts empty", () => {
    expect(initialState().panelWait).toBeNull();
    const s = applyEvent(initialState(), WAIT);
    expect(s.panelWait).toEqual({ asked: true, waitSec: 38 });
    expect(s.notices).toEqual([]);
    expect(channelOf(WAIT)).toBe("panel");
  });
  it("a longer or newer wait replaces it", () => {
    expect(applyEvent(applyEvent(initialState(), WAIT), { ...WAIT, waitSec: 12 }).panelWait).toEqual({ asked: true, waitSec: 12 });
  });
  it("a limit with no number is kept as asked: false", () => {
    expect(applyEvent(initialState(), LIMITING).panelWait).toEqual({ asked: false });
  });
  it("is cleared by the panel's first statement", () => {
    expect(applyEvent(applyEvent(initialState(), WAIT), panelText('panel = Panel("A", [])')).panelWait).toBeNull();
  });
  it("is not cleared by a bare done or error event: the panel's own request ends it (use-investigation)", () => {
    expect(applyEvent(applyEvent(initialState(), WAIT), { type: "done" }).panelWait).not.toBeNull();
    expect(applyEvent(applyEvent(initialState(), WAIT), { type: "error", message: "x" }).panelWait).not.toBeNull();
  });
  it("is cleared when a new panel is asked for (the selection changes)", () => {
    expect(startPanel(applyEvent(initialState(), WAIT), "reporter").panelWait).toBeNull();
  });
  it("a map statement does not clear it", () => {
    expect(applyEvent(applyEvent(initialState(), WAIT), { type: "statements", target: "map", text: "x" }).panelWait).toEqual({ asked: true, waitSec: 38 });
  });
});

describe("the loading state", () => {
  it("says what lda.gov asked, under the building line, as a status", () => {
    render(<PanelEmpty phase={emptyPhase(waiting(), "FANUC", null)} />);
    expect(screen.getByText("Building the panel for FANUC.")).toBeTruthy();
    const line = screen.getByText("lda.gov asked us to wait 38 s. The panel fills in when it answers.");
    expect(line.closest("[role=status]")).toBeTruthy();
  });
  it("with no number from lda.gov, says it is limiting requests and shows no seconds", () => {
    render(<PanelEmpty phase={emptyPhase(waiting(LIMITING), "FANUC", null)} />);
    const line = screen.getByText("lda.gov is limiting requests. Trying again shortly.");
    expect(line.closest("[role=status]")).toBeTruthy();
    expect(screen.queryByText(/asked us to wait/)).toBeNull();
    expect(screen.queryByText(/\d+ s\b/)).toBeNull();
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
    expect(replay([seg]).panelWait).toBeNull();
    expect(keptEvents([WAIT])).toEqual([]); // and it is not saved at all
  });
});
