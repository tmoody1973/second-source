// @vitest-environment jsdom
// Phone plan Task 3, step 0: on a phone the map's status line folds to its count and a Details button, so the map keeps its room
// (components/workspace/Notices.tsx). Every word is still there, one press away. Sizes are measured in tests/e2e/phone-bar.spec.ts.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MapStatus } from "@/components/workspace/Notices";
import { channelOf, type Notice } from "@/lib/workspace/investigation";
import type { StreamEvent } from "@/lib/stream/events";

afterEach(cleanup);

describe("MapStatus folded (phones)", () => {
  const notice = (event: StreamEvent): Notice => ({ channel: channelOf(event), event });
  const MAP = 'root = MapCanvas([n1], [])\nn1 = MapNode("client:1", "organization", "A CLIENT", null, "tentative")';
  const notices = [notice({ type: "records_map", drawn: 1, notDrawn: 0 }), notice({ type: "link_dropped", from: "client:1", to: "bill:1", recordRef: "r1", reason: "record_not_on_file" })];

  it("shows the count line and a Details button; the rest opens in place, word for word", () => {
    const { container: full } = render(<MapStatus map={MAP} notices={notices} />);
    const words = full.textContent;
    cleanup();
    render(<MapStatus map={MAP} notices={notices} fold />);
    expect(screen.getByText("Map · 1 node · 0 leads")).toBeTruthy();
    const details = screen.getByRole("button", { name: "Details" });
    expect(details.getAttribute("aria-expanded")).toBe("false");
    expect(details.className).toMatch(/min-h-11/);
    const rest = document.getElementById(details.getAttribute("aria-controls") ?? "")!;
    expect(rest.hidden).toBe(true);
    expect(rest.textContent).toContain("Drawn from the records alone, without the model");
    fireEvent.click(details);
    expect(details.getAttribute("aria-expanded")).toBe("true");
    expect(rest.hidden).toBe(false);
    // Nothing removed or reworded: the same words as the desktop line, in the same order.
    const shown = [...document.querySelectorAll("[role=status] span")].map((s) => s.textContent).join("");
    expect(shown).toBe(words);
  });

  it("with nothing more than the count, there is no Details button", () => {
    render(<MapStatus map={MAP} notices={[]} fold />);
    expect(screen.getByText("Map · 1 node · 0 leads")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Details" })).toBeNull();
  });
});
