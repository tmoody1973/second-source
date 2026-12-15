// @vitest-environment jsdom
// Finding 1 (Task 19 review): the map fits what it draws. fitView once at mount left a tap's branch below the fold.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { LinkView, NodeView } from "@/lib/map/display";

const fitView = vi.fn<(opts?: object) => Promise<boolean>>(async () => true);
vi.mock("@xyflow/react", async (real) => {
  const mod = await real<typeof import("@xyflow/react")>();
  return { ...mod, useReactFlow: () => ({ ...mod.useReactFlow(), fitView, getZoom: () => 0.6 }) };
});

const { MapCanvasView } = await import("@/components/map/MapCanvas");
const { MapProvider } = await import("@/components/map/map-context");
const { installReactFlowShims } = await import("./rf-shims");

beforeAll(installReactFlowShims);
afterEach(() => {
  cleanup();
  fitView.mockClear();
});

const box = (n: number): NodeView => ({ id: `client:${n}`, kind: "organization", label: `CLIENT ${n}`, tier: "tentative" });
const links: LinkView[] = [];
const view = (nodes: NodeView[], selectedNodeId: string | null = null) => (
  <MapProvider value={{ onSelectNode: () => {}, selectedNodeId }}>
    <div style={{ width: 1000, height: 600 }}><MapCanvasView nodes={nodes} links={links} /></div>
  </MapProvider>
);
const wholeMapFits = () => fitView.mock.calls.filter(([o]) => o !== undefined && !("nodes" in (o as object)));

describe("the map fits what it draws", () => {
  it("refits the whole map, with padding that clears the status line, each time it gains boxes", () => {
    const { rerender } = render(view([box(1), box(2)]));
    const before = wholeMapFits().length;
    rerender(view([box(1), box(2), box(3), box(4)]));
    const after = wholeMapFits();
    expect(after.length).toBe(before + 1);
    const opts = after.at(-1)?.[0] as { padding: { top: string } };
    expect(parseFloat(opts.padding.top)).toBeGreaterThanOrEqual(48);
    rerender(view([box(1), box(2), box(3), box(4)])); // same boxes: no refit
    expect(wholeMapFits().length).toBe(before + 1);
  });

  it("brings the selected box into view at the current zoom", () => {
    const { rerender } = render(view([box(1), box(2)]));
    rerender(view([box(1), box(2)], "client:2"));
    expect(fitView).toHaveBeenLastCalledWith(expect.objectContaining({ nodes: [{ id: "client:2" }], minZoom: 0.6, maxZoom: 0.6 }));
  });

  it("puts the legend outside the flow area, as a plain text row", () => {
    const { container } = render(view([box(1)]));
    const legend = screen.getByRole("group", { name: "Legend" });
    expect(container.querySelector(".react-flow")?.contains(legend)).toBe(false);
    expect(legend.className).not.toMatch(/border/);
  });
});
