// @vitest-environment jsdom
// Phone plan Task 3, step 0: on a phone the map's status line folds to its count and a Details button, so the map keeps its room
// (components/workspace/Notices.tsx). Every word is still there, one press away. Sizes are measured in tests/e2e/phone-bar.spec.ts.
// Fix round 1 (rule 5): a part that says the count is not complete (something not drawn, a part not shown, a count lda.gov only
// answered in part) is never folded: it stays in view beside the count, word for word, in a live region that is not hidden.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MapStatus } from "@/components/workspace/Notices";
import { WordingProvider } from "@/lib/plain/wording-context";
import { channelOf, type Notice } from "@/lib/workspace/investigation";
import type { StreamEvent } from "@/lib/stream/events";

afterEach(cleanup);

const notice = (event: StreamEvent): Notice => ({ channel: channelOf(event), event });
const MAP = 'root = MapCanvas([n1], [])\nn1 = MapNode("client:1", "organization", "A CLIENT", null, "tentative")';
const RECORDS: StreamEvent = { type: "records_map", drawn: 1, notDrawn: 0 };
const RANKED: StreamEvent = { type: "ranked", shown: 14, of: 14, others: 45, bill: { label: "S. 1367", title: "NO FAKES Act of 2025" } };

/** The desktop line's parts, as spans, for the same notices: the words the phone must show unchanged. */
function desktopParts(events: StreamEvent[], plain: boolean): string[] {
  const { container } = render(<WordingProvider value={{ plain, bill: false }}><MapStatus map={MAP} notices={events.map(notice)} /></WordingProvider>);
  const parts = [...container.querySelectorAll("[role=status] > span")].map((s) => s.textContent ?? "");
  cleanup();
  return parts;
}
function folded(events: StreamEvent[], plain = false) {
  render(<WordingProvider value={{ plain, bill: false }}><MapStatus map={MAP} notices={events.map(notice)} fold /></WordingProvider>);
  const details = screen.queryByRole("button", { name: "Details" });
  const rest = details ? document.getElementById(details.getAttribute("aria-controls") ?? "") : null;
  /** The spans in view while folded: every live region's spans that are not inside the hidden paragraph. */
  const visible = () => [...document.querySelectorAll("[role=status] span")].filter((s) => !s.closest("[hidden]")).map((s) => s.textContent ?? "");
  return { details, rest, visible };
}

describe("MapStatus folded (phones)", () => {
  it("shows the count line and a Details button; the method text opens in place, word for word", () => {
    const events = [RECORDS, RANKED];
    const words = desktopParts(events, false);
    const { details, rest, visible } = folded(events);
    expect(visible()).toEqual(["Map · 1 node · 0 leads"]);
    expect(details!.getAttribute("aria-expanded")).toBe("false");
    expect(details!.className).toMatch(/min-h-11/);
    expect(rest!.hidden).toBe(true);
    expect(rest!.textContent).toContain("Drawn from the records alone, without the model");
    fireEvent.click(details!);
    expect(details!.getAttribute("aria-expanded")).toBe("true");
    expect(rest!.hidden).toBe(false);
    // Nothing removed or reworded: each desktop part, once, unchanged.
    expect([...visible()].sort()).toEqual([...words].sort());
  });

  it("with nothing more than the count, there is no Details button", () => {
    const { details, visible } = folded([]);
    expect(visible()).toEqual(["Map · 1 node · 0 leads"]);
    expect(details).toBeNull();
  });

  // Each gap kind, alone beside the method text: the gap part is in view while folded, exactly as the desktop line says it.
  const GAPS: [string, StreamEvent, string][] = [
    ["a line not drawn", { type: "link_dropped", from: "client:1", to: "bill:1", recordRef: "r1", reason: "record_not_on_file" }, "1 line not drawn: no matching filing"],
    ["a box not drawn", { type: "node_capped", nodeId: "client:2" }, "1 box not drawn: over the limit for one answer"],
    ["a part of the reply not shown", { type: "statement_dropped", name: "n9", reason: "malformed" }, "1 part of the reply not shown"],
    ["members held back (decision 062)", { type: "committee_map", heldBack: 2 }, "2 members not drawn: a channel of their records could not be read, or was read only in part"],
  ];
  for (const [kind, gap, text] of GAPS) {
    it(`${kind}: stays in view, word for word, and the method text stays folded`, () => {
      const events = [RECORDS, RANKED, gap];
      expect(desktopParts(events, false)).toContain(text);
      const { visible, rest } = folded(events);
      expect(visible()).toEqual(["Map · 1 node · 0 leads", text]);
      expect(rest!.hidden).toBe(true);
      expect(rest!.textContent).toContain("Drawn from the records alone, without the model");
    });
  }

  it("filers and clients read but not drawn (no ranking): stays in view, word for word", () => {
    const events: StreamEvent[] = [{ type: "records_map", drawn: 13, notDrawn: 306 }];
    const text = "306 filers and clients on the forms read not drawn";
    expect(desktopParts(events, false)).toContain(text);
    expect(folded(events).visible()).toEqual(["Map · 1 node · 0 leads", text]);
  });

  it("a ranking lda.gov answered only in part: the whole ranked line stays in view, in either voice", () => {
    for (const plain of [false, true]) {
      const events: StreamEvent[] = [RECORDS, { ...RANKED, partial: true } as StreamEvent];
      const ranked = desktopParts(events, plain).find((p) => p.includes("lda.gov"))!;
      expect(ranked).toMatch(plain ? /lda\.gov was busy, so the list may be longer/ : /there may be more filings than these/);
      const { visible, rest } = folded(events, plain);
      expect(visible()).toEqual(["Map · 1 node · 0 leads", ranked]);
      expect(rest!.textContent).toBe("Drawn from the records alone, without the model");
      cleanup();
    }
  });

  it("takes the map's own button (Walk me through this) right after Details, before the folded method text", () => {
    render(<MapStatus map={MAP} notices={[RECORDS, RANKED].map(notice)} fold action={<button type="button">Walk me through this</button>} />);
    const details = screen.getByRole("button", { name: "Details" });
    const walk = screen.getByRole("button", { name: "Walk me through this" });
    const rest = document.getElementById(details.getAttribute("aria-controls") ?? "")!;
    expect(details.nextElementSibling).toBe(walk);
    expect(walk.compareDocumentPosition(rest) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a gap is in the live region that is in view, not only in the hidden paragraph", () => {
    folded([RECORDS, RANKED, { type: "committee_map", heldBack: 2 }]);
    const live = [...document.querySelectorAll("[role=status]")].filter((el) => !el.closest("[hidden]"));
    expect(live.some((el) => el.textContent?.includes("2 members not drawn"))).toBe(true);
  });
});
