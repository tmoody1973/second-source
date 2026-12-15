// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MapCanvasView } from "@/components/map/MapCanvas";
import { MapProvider } from "@/components/map/map-context";
import { ldaPrintUrl } from "@/lib/hunts/common";
import type { LinkView, NodeView } from "@/lib/map/display";
import { recordUrl } from "@/lib/map/record-url";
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

const draw = (links: LinkView[], over: Partial<Parameters<typeof MapProvider>[0]["value"]> = {}) => {
  const onSelectNode = vi.fn();
  const view = render(
    <MapProvider value={{ onSelectNode, recordUrl, ...over }}>
      <div style={{ width: 1000, height: 600 }}><MapCanvasView nodes={nodes} links={links} /></div>
    </MapProvider>,
  );
  return { onSelectNode, ...view };
};

describe("map components", () => {
  it("draws a ground_truth link solid, named for a screen reader, and opens its filing in a new tab", () => {
    const { container } = draw([solid]);
    const a = screen.getByRole("link", { name: "From DLA PIPER LLP (US) to FANUC AMERICA CORPORATION, hired, whole filing, all issues" });
    expect(a.getAttribute("href")).toBe(ldaPrintUrl("0200656a-c22b-464c-a506-6fe1932e4dde"));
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
    draw([solid], { recordUrl: () => null });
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

  it("always shows the legend", () => {
    draw([]);
    const legend = screen.getByRole("group", { name: "Legend" });
    expect(within(legend).getByText(/one filed record/i)).toBeTruthy();
    expect(within(legend).getByText(/inferred, needs a check/i)).toBeTruthy();
    expect(within(legend).getByText(/selected/i)).toBeTruthy();
  });
});
