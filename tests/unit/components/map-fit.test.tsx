// @vitest-environment jsdom
// Finding 1 (Task 19 review): the map fits what it draws. fitView once at mount left a tap's branch below the fold.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { LinkView, NodeView } from "@/lib/map/display";

const fitView = vi.fn<(opts?: object) => Promise<boolean>>(async () => true);
// The map's size on the canvas: small fits the flow area at zoom 1 or more, large does not.
const SMALL = { x: 0, y: 0, width: 10, height: 10 };
const LARGE = { x: 0, y: 0, width: 10_000, height: 10_000 };
let bounds = SMALL;
const getNodesBounds = vi.fn<(ids: string[]) => typeof SMALL>(() => bounds);
const setViewport = vi.fn<(v: { zoom: number }) => Promise<boolean>>(async () => true);
vi.mock("@xyflow/react", async (real) => {
  const mod = await real<typeof import("@xyflow/react")>();
  return { ...mod, useReactFlow: () => ({ ...mod.useReactFlow(), fitView, setViewport, getZoom: () => 0.6, getNodesBounds }) };
});

const { MapCanvasView } = await import("@/components/map/MapCanvas");
const { MapProvider } = await import("@/components/map/map-context");
const { installReactFlowShims } = await import("./rf-shims");

beforeAll(installReactFlowShims);
afterEach(() => {
  cleanup();
  fitView.mockClear();
  setViewport.mockClear();
  getNodesBounds.mockClear();
  getNodesBounds.mockImplementation(() => bounds);
  bounds = SMALL;
});

const box = (n: number): NodeView => ({ id: `client:${n}`, kind: "organization", label: `CLIENT ${n}`, tier: "tentative" });
const links: LinkView[] = [];
const view = (nodes: NodeView[], selectedNodeId: string | null = null, streaming = false, rank?: readonly string[]) => (
  <MapProvider value={{ onSelectNode: () => {}, selectedNodeId, streaming }}>
    <div style={{ width: 1000, height: 600 }}><MapCanvasView nodes={rank ? nodes.map((n) => (rank.includes(n.id) ? { ...n, rank: rank.indexOf(n.id) + 1 } : n)) : nodes} links={links} /></div>
  </MapProvider>
);
type FitOpts = { nodes?: { id: string }[]; minZoom?: number; maxZoom?: number; padding?: { top: string } };
const calls = () => fitView.mock.calls.map(([o]) => o as FitOpts | undefined).filter((o): o is FitOpts => o !== undefined);
const wholeMapFits = () => calls().filter((o) => o.nodes === undefined);
// A growth fit is any fit that is not the selection focus (which pins the zoom: minZoom === maxZoom).
const growthFits = () => calls().filter((o) => o.minZoom === undefined || o.minZoom !== o.maxZoom);
const boxes = (n: number) => Array.from({ length: n }, (_, i) => box(i + 1));

describe("the map fits what it draws", () => {
  // T30a: the status line moved above the canvas (Workspace), so the top padding no longer has to clear it.
  it("refits the whole map, with padding on every side, each time it gains boxes", () => {
    const { rerender } = render(view([box(1), box(2)]));
    const before = wholeMapFits().length;
    rerender(view([box(1), box(2), box(3), box(4)]));
    const after = wholeMapFits();
    expect(after.length).toBe(before + 1);
    const opts = after.at(-1) as { padding: { top: string } };
    expect(parseFloat(opts.padding.top)).toBeGreaterThanOrEqual(24);
    rerender(view([box(1), box(2), box(3), box(4)])); // same boxes: no refit
    expect(wholeMapFits().length).toBe(before + 1);
  });

  it("brings the selected box into view at the current zoom", () => {
    const { rerender } = render(view([box(1), box(2)]));
    rerender(view([box(1), box(2)], "client:2"));
    expect(fitView).toHaveBeenLastCalledWith(expect.objectContaining({ nodes: [{ id: "client:2" }], minZoom: 0.6, maxZoom: 0.6 }));
  });

  it("refits once per growth batch: nothing while the boxes stream in, one fit when they stop", () => {
    const { rerender } = render(view(boxes(2), null, true));
    const before = growthFits().length;
    rerender(view(boxes(3), null, true));
    rerender(view(boxes(4), null, true));
    expect(growthFits().length).toBe(before); // the view does not jump per streamed box
    rerender(view(boxes(4), null, false));
    expect(growthFits().length).toBe(before + 1);
    rerender(view(boxes(4), null, false));
    expect(growthFits().length).toBe(before + 1);
  });

  it("keeps a pan the person made while the boxes streamed in", () => {
    const { container, rerender } = render(view(boxes(2)));
    rerender(view(boxes(2), null, true));
    const before = growthFits().length;
    rerender(view(boxes(4), null, true));
    const pane = container.querySelector(".react-flow__pane");
    expect(pane).not.toBeNull();
    act(() => {
      fireEvent.wheel(pane as Element, { deltaY: 40 });
    });
    rerender(view(boxes(4), null, false));
    expect(growthFits().length).toBe(before);
  });

  it("fits the whole map only while it stays readable (zoom 1 or more); otherwise the tapped box and its new branch", () => {
    const { rerender } = render(view(boxes(2)));
    bounds = LARGE;
    rerender(view(boxes(2), "client:2"));
    fitView.mockClear();
    getNodesBounds.mockClear();
    rerender(view(boxes(5), "client:2"));
    expect(growthFits()).toEqual([]); // not the whole map
    expect(getNodesBounds.mock.calls.map(([ids]) => [...ids].sort())).toContainEqual(["client:2", "client:3", "client:4", "client:5"]);
    expect(setViewport).toHaveBeenCalledTimes(1);
    expect(setViewport.mock.calls[0]?.[0].zoom).toBe(1);
    bounds = SMALL;
    rerender(view(boxes(6), "client:2"));
    expect(growthFits().at(-1)?.nodes).toBeUndefined();
  });

  // Ruling 2 of 2026-12-18 (decision 039): a ranked bill map now holds about 25 boxes. Its text never drops under DESIGN.md's 12px
  // floor: too big to fit at reading zoom, it opens at reading zoom on its top-left corner (the bill and the top of the ranking),
  // and the rest is a pan or the Fit map button away, which also stays at reading zoom.
  it("a ranked bill map too big to fit opens at reading zoom on its top-left corner, and Fit map never goes below it", () => {
    bounds = LARGE;
    const ranked = boxes(25).map((b) => b.id);
    const { rerender } = render(view(boxes(25), null, true, ranked));
    fitView.mockClear();
    setViewport.mockClear();
    rerender(view(boxes(25), null, false, ranked));
    expect(wholeMapFits()).toHaveLength(0);
    expect(setViewport).toHaveBeenCalledTimes(1);
    expect(setViewport.mock.calls[0]?.[0]).toEqual({ zoom: 1, x: 24, y: 24 }); // the layout's corner, in the padded corner
    fitView.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Fit map" }));
    expect(fitView).toHaveBeenCalledWith(expect.objectContaining({ minZoom: 1, maxZoom: 1 }));
  });

  // Live CHIPS run, 2026-12-18: the server's completion boxes arrive in a second batch, after the model's, and the view went to
  // that batch at the bottom of the ranking. A ranked first answer always opens on the corner where the top of the ranking sits.
  it("a ranked bill map whose server completion arrives in a later batch still opens on its top-left corner", () => {
    // Each box n sits 1000px below box n-1, so the new batch's bounds start far below the corner.
    getNodesBounds.mockImplementation((ids) => {
      const n = ids.map((id) => Number(id.split(":")[1]));
      const [lo, hi] = [Math.min(...n), Math.max(...n)];
      return { x: 0, y: (lo - 1) * 1000, width: 10_000, height: (hi - lo + 1) * 1000 };
    });
    const all = boxes(25);
    const ranked = all.map((b) => b.id);
    const { rerender } = render(view(all.slice(0, 6), null, true, ranked));
    rerender(view(all.slice(0, 6), null, false, ranked));
    rerender(view(all.slice(0, 6), null, true, ranked));
    setViewport.mockClear();
    getNodesBounds.mockClear();
    rerender(view(all, null, false, ranked));
    expect(getNodesBounds.mock.calls.map(([ids]) => ids.length)).toContain(25); // the whole map, not the new batch
    expect(setViewport.mock.calls.at(-1)?.[0]).toEqual({ zoom: 1, x: 24, y: 24 });
  });

  it("a ranked bill map that fits at reading zoom is fitted whole", () => {
    const ranked = boxes(3).map((b) => b.id);
    const { rerender } = render(view(boxes(3), null, true, ranked));
    fitView.mockClear();
    rerender(view(boxes(3), null, false, ranked));
    expect(wholeMapFits()).toHaveLength(1);
    expect(wholeMapFits()[0]?.maxZoom).toBe(1);
  });

  it("puts the legend outside the flow area, as a plain text row", () => {
    const { container } = render(view([box(1)]));
    const legend = screen.getByRole("group", { name: "Legend" });
    expect(container.querySelector(".react-flow")?.contains(legend)).toBe(false);
    expect(legend.className).not.toMatch(/border/);
  });
});

// T30a: after a pan or zoom, one button frames the whole map again, at no less than the reading zoom; it sits in the legend row,
// outside the flow area, so it never covers a box.
describe("Fit map", () => {
  it("is a real button below the canvas that fits the whole map, never under the reading zoom", () => {
    const { container } = render(view([box(1), box(2)]));
    const button = screen.getByRole("button", { name: "Fit map" });
    expect(container.querySelector(".react-flow")?.contains(button)).toBe(false);
    fitView.mockClear();
    fireEvent.click(button);
    expect(fitView).toHaveBeenCalledWith(expect.objectContaining({ minZoom: 1, duration: 300 }));
  });
});
