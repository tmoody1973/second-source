// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MapCanvasView } from "@/components/map/MapCanvas";
import { labelPoint } from "@/components/map/MapLinkEdge";
import { MapProvider } from "@/components/map/map-context";
import type { LinkView, NodeView } from "@/lib/map/display";
import { RecordProvider, type RecordLookup } from "@/lib/records/record-context";
import { installReactFlowShims } from "./rf-shims";

beforeAll(installReactFlowShims);
afterEach(cleanup);

const FILING = "lda:0200656a-c22b-464c-a506-6fe1932e4dde";
const nodes: NodeView[] = [
  { id: "registrant:76855", kind: "lobbying_firm", label: "DLA PIPER LLP (US)", tier: "tentative" },
  { id: "client:70592", kind: "organization", label: "FANUC AMERICA CORPORATION", tier: "tentative" },
  { id: "client:74403", kind: "organization", label: "PATH ROBOTICS", tier: "tentative", state: "dropped" },
];
const solid: LinkView = { from: "registrant:76855", to: "client:70592", relationship: "hired", recordRef: FILING, tier: "ground_truth", amountLabel: "whole filing, all issues" };
const dashed: LinkView = { from: "registrant:76855", to: "client:74403", relationship: "hired", recordRef: "lda:dd1167c8-bdd9-4b20-970d-a5c0523e07fc", tier: "tentative" };

// The url the stored record carries (the cache's url column), deliberately not the one a ref would parse to (ruling 5d).
const STORED_URL = "https://lda.gov/api/v1/filings/0200656a-c22b-464c-a506-6fe1932e4dde/";
const stored = (ref: string): RecordLookup | null => (ref === FILING ? { url: STORED_URL } : null);

type Over = { recordFor?: (ref: string) => RecordLookup | null; selectedNodeId?: string; nodes?: NodeView[] };
const draw = (links: LinkView[], over: Over = {}) => {
  const onSelectNode = vi.fn();
  const view = render(
    <RecordProvider value={{ recordFor: over.recordFor ?? stored, onRetry: () => {} }}>
      <MapProvider value={{ onSelectNode, selectedNodeId: over.selectedNodeId }}>
        <div style={{ width: 1000, height: 600 }}><MapCanvasView nodes={over.nodes ?? nodes} links={links} /></div>
      </MapProvider>
    </RecordProvider>,
  );
  return { onSelectNode, ...view };
};

describe("map components", () => {
  it("draws a ground_truth link solid, named for a screen reader, and opens the stored record's filing in a new tab", () => {
    const { container } = draw([solid]);
    const a = screen.getByRole("link", { name: "From DLA PIPER LLP (US) to FANUC AMERICA CORPORATION, hired, whole filing, all issues" });
    expect(a.getAttribute("href")).toBe(STORED_URL);
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    const path = container.querySelector('path[data-tier="solid"]');
    expect(path).not.toBeNull();
    expect(path!.getAttribute("stroke-dasharray")).toBeNull();
  });

  it("draws a tentative link dashed 6 on 6 off, and a click says it needs a check, opening nothing", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { container } = draw([dashed]);
    expect(container.querySelector('path[data-tier="dashed"]')!.getAttribute("stroke-dasharray")).toBe("6 6");
    expect(screen.queryByRole("link", { name: /^PATH ROBOTICS/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "From DLA PIPER LLP (US) to PATH ROBOTICS, hired" }));
    expect(screen.getByRole("status").textContent).toBe("Inferred. Needs a check.");
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it("a solid link with no record address is not a link and says so", () => {
    draw([solid], { recordFor: () => null });
    expect(screen.queryByRole("link", { name: /^FANUC/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /FANUC AMERICA CORPORATION, hired, whole filing, all issues/ }));
    expect(screen.getByRole("status").textContent).toBe("Record link not available");
  });

  it("every node is a focusable button; Enter and click call onSelectNode; a dropped node is still there", () => {
    const { onSelectNode } = draw([solid, dashed]);
    const buttons = screen.getAllByRole("button", { name: /^(DLA|FANUC|PATH)/ });
    expect(buttons).toHaveLength(3);
    buttons.forEach((b) => expect(b.tabIndex).toBeGreaterThanOrEqual(0));
    buttons[0]!.focus();
    expect(document.activeElement).toBe(buttons[0]);
    fireEvent.keyDown(buttons[0]!, { key: "Enter" });
    expect(onSelectNode).toHaveBeenLastCalledWith("registrant:76855");
    fireEvent.click(buttons[1]!);
    expect(onSelectNode).toHaveBeenLastCalledWith("client:70592");
    const dropped = screen.getByRole("button", { name: /^PATH ROBOTICS/ });
    expect(dropped.getAttribute("data-state")).toBe("dropped");
  });

  it("draws a node solid when a ground_truth link touches it, dashed otherwise", () => {
    draw([solid, dashed]);
    expect(screen.getByRole("button", { name: /^FANUC/ }).getAttribute("data-border")).toBe("solid");
    expect(screen.getByRole("button", { name: /^PATH ROBOTICS/ }).getAttribute("data-border")).toBe("dashed");
  });

  it("a selected node is visibly selected on every kind, a lead included (never coral on coral)", () => {
    const lead: NodeView = { id: "client:71207", kind: "lead", label: "Repeated lobbyist team", tier: "tentative" };
    draw([], { nodes: [...nodes, lead], selectedNodeId: "client:71207" });
    const chosen = screen.getByRole("button", { name: /^Repeated lobbyist team/ });
    expect(chosen.getAttribute("aria-pressed")).toBe("true");
    expect(chosen.getAttribute("data-state")).toBe("selected");
    expect(chosen.className).toContain("outline-bone"); // a bone outline outside the coral box
    const firm = screen.getByRole("button", { name: /^DLA PIPER/ });
    expect(firm.getAttribute("aria-pressed")).toBe("false");
    cleanup();
    draw([], { selectedNodeId: "registrant:76855" });
    const box = screen.getByRole("button", { name: /^DLA PIPER/ });
    expect(box.getAttribute("aria-pressed")).toBe("true");
    expect(box.className).toContain("border-coral");
  });

  it("always shows the legend", () => {
    draw([]);
    const legend = screen.getByRole("group", { name: "Legend" });
    expect(within(legend).getByText(/one filed record/i)).toBeTruthy();
    expect(within(legend).getByText(/inferred, needs a check/i)).toBeTruthy();
    expect(within(legend).getByText(/selected/i)).toBeTruthy();
  });
});

describe("link labels (task 22: labels on a shared trunk stacked on one spot)", () => {
  it("a label sits at the end of its line, left of the box it points to, not at the line's midpoint", () => {
    expect(labelPoint(500, 300)).toEqual({ x: 492, y: 300 });
  });

  it("labels into the same box stack a touch target apart, centred on the box", () => {
    const ys = [0, 1].map((s) => labelPoint(500, 300, s, 2).y);
    expect(ys).toEqual([278, 322]);
  });

  it("many labels into one box stay within its band, so they never reach the next box's labels", () => {
    const ys = [0, 1, 2, 3, 4].map((s) => labelPoint(500, 300, s, 5).y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(96 - 20);
    expect(new Set(ys).size).toBe(5);
  });

  it("two links into one box get different label positions on the map", () => {
    const both: LinkView[] = [solid, { ...solid, from: "client:74403", recordRef: "lda:dd1167c8-bdd9-4b20-970d-a5c0523e07fc", relationship: "lists_lobbyist" }];
    const { container } = draw(both);
    const spots = [...container.querySelectorAll<HTMLElement>(".react-flow__edgelabel-renderer [style*='translate']")].map((e) => e.style.transform);
    expect(spots).toHaveLength(2);
    expect(new Set(spots).size).toBe(2);
  });
});
