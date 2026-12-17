// Task 23: the panel's fact rows reach the browser with the panel, for the dials; a new panel drops the old one's rows.
import { describe, expect, it } from "vitest";
import { applyEvent, channelOf, initialState, startPanel } from "@/lib/workspace/investigation";
import type { StreamEvent } from "@/lib/stream/events";

const ROWS: StreamEvent = { type: "panel_rows", nodeId: "registrant:1", rows: [], cut: null, plain: true };

describe("panel_rows", () => {
  it("is kept with the panel, never shown as a notice", () => {
    const s = applyEvent(initialState(), ROWS);
    expect(s.panelRows).toEqual({ nodeId: "registrant:1", rows: [], cut: null, plain: true });
    expect(s.notices).toEqual([]);
    expect(channelOf(ROWS)).toBe("panel");
  });

  it("a new panel on its way drops the old rows", () => {
    expect(startPanel(applyEvent(initialState(), ROWS), "everyone").panelRows).toBeNull();
  });

  it("starts with none", () => {
    expect(initialState().panelRows).toBeNull();
  });
});
