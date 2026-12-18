// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MapCanvasView } from "@/components/map/MapCanvas";
import { MapProvider } from "@/components/map/map-context";
import type { LinkView, NodeView } from "@/lib/map/display";
import { RecordProvider, type RecordLookup } from "@/lib/records/record-context";
import { WordingProvider } from "@/lib/plain/wording-context";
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
    const a = screen.getByRole("link", { name: "From DLA PIPER LLP (US) to FANUC AMERICA CORPORATION, hired, filed record" });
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
    fireEvent.click(screen.getByRole("button", { name: "From DLA PIPER LLP (US) to PATH ROBOTICS, hired, inferred, needs a check" }));
    expect(screen.getByRole("status").textContent).toBe("Inferred. Needs a check.");
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it("a solid link with no record address is not a link and says so", () => {
    draw([solid], { recordFor: () => null });
    expect(screen.queryByRole("link", { name: /^FANUC/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /FANUC AMERICA CORPORATION, hired, filed record$/ }));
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

describe("draw-in (task 24b)", () => {
  it("a box fades and scales in, a solid line draws along its path, a dashed one fades in", () => {
    const { container } = draw([solid, dashed]);
    expect(screen.getByRole("button", { name: /^FANUC/ }).classList.contains("map-box-in")).toBe(true);
    const paths = Object.fromEntries([...container.querySelectorAll<SVGPathElement>("path[data-tier]")].map((p) => [p.dataset.tier, p]));
    expect(paths.solid?.classList.contains("map-line-draw")).toBe(true);
    expect(paths.solid?.getAttribute("pathLength")).toBe("1");
    expect(paths.dashed?.classList.contains("map-line-fade")).toBe(true);
    expect(paths.dashed?.getAttribute("pathLength")).toBeNull(); // its 6 6 dashes are in pixels
  });

  it("a line draws from the box already there toward the newer one", () => {
    // the firm arrived first and sits right of the organization: its line is drawn starting from the firm's end
    const firstFirm = draw([solid], { nodes: [nodes[0] as NodeView, nodes[1] as NodeView] });
    const d1 = firstFirm.container.querySelector<SVGPathElement>("path[data-tier]")?.getAttribute("d") ?? "";
    cleanup();
    const firstOrg = draw([solid], { nodes: [nodes[1] as NodeView, nodes[0] as NodeView] });
    const d2 = firstOrg.container.querySelector<SVGPathElement>("path[data-tier]")?.getAttribute("d") ?? "";
    const start = (d: string) => d.split(" L ")[0];
    expect(start(d1)).not.toBe(start(d2));
  });
});

describe("a line's receipt (task 24b)", () => {
  const receipted: LinkView = { ...solid, filedUsd: 40000, filedKind: "income", filedPeriod: "Q2 2025", filedDate: "2025-07-20", filedFirm: 76855, filedClient: 70592, filedType: "Q2", filedFirmName: "DLA PIPER LLP (US)", filedClientName: "FANUC AMERICA CORPORATION" };
  const square = () => screen.getByRole("link", { name: /^From DLA PIPER LLP \(US\) to FANUC AMERICA CORPORATION, hired/ });
  const card = () => screen.queryByRole("group", { name: "Filing receipt" });

  it("hovering a solid line's square shows the stored record's facts and a link to the filing", () => {
    draw([receipted]);
    expect(card()).toBeNull();
    fireEvent.mouseEnter(square());
    const c = card() as HTMLElement;
    for (const t of ["Client: FANUC AMERICA CORPORATION", "Firm: DLA PIPER LLP (US)", "Report", "Q2 2025, posted 2025-07-20", "$40,000 income, whole filing, all issues"]) expect(within(c).getByText(t)).toBeTruthy();
    expect(within(c).getByRole("link", { name: "Open the filing" }).getAttribute("href")).toBe(STORED_URL);
    fireEvent.mouseLeave(square());
    expect(card()).toBeNull();
  });

  it("an open receipt sits above the boxes (seen at 1440x900: boxes covered it), a closed square stays below them", () => {
    draw([receipted]);
    const layer = () => square().parentElement as HTMLElement; // the square's wrapper in React Flow's label layer
    expect(layer().style.zIndex).toBe("");
    fireEvent.mouseEnter(square());
    expect(Number(layer().style.zIndex)).toBeGreaterThan(1000); // React Flow raises a selected box to 1000
  });

  it("leaves out a fact the record does not give", () => {
    draw([{ ...receipted, filedUsd: undefined, filedKind: undefined }]);
    fireEvent.mouseEnter(square());
    expect(within(card() as HTMLElement).queryByText(/whole filing/)).toBeNull();
  });

  it("keyboard focus opens it and Escape closes it", () => {
    draw([receipted]);
    fireEvent.focus(square());
    expect(card()).not.toBeNull();
    fireEvent.keyDown(square(), { key: "Escape" });
    expect(card()).toBeNull();
  });

  it("on touch the first tap opens the receipt instead of the filing; the receipt's link opens the filing", () => {
    draw([receipted]);
    fireEvent.pointerDown(square(), { pointerType: "touch" });
    expect(fireEvent.click(square())).toBe(false); // fireEvent.click is false when the default (following the link) was prevented
    expect(card()).not.toBeNull();
    fireEvent.mouseLeave(square());
    fireEvent.pointerDown(square(), { pointerType: "mouse" });
    expect(fireEvent.click(square())).toBe(true); // a mouse click on the square still opens the filing
  });

  it("a dashed line's receipt says it is inferred and needs a check", () => {
    draw([dashed]);
    fireEvent.mouseEnter(screen.getByRole("button", { name: /^From DLA PIPER LLP \(US\) to PATH ROBOTICS/ }));
    expect(within(card() as HTMLElement).getByText("Inferred. Needs a check.")).toBeTruthy();
  });

  // Ruling 2 (2026-12-18, decision 038; rule 3): two client records whose names match once case and endings are set aside stay
  // two boxes; the dashed line between them never says "same as", and the person decides.
  it("a dashed same_as line between two client records says similar name, not confirmed to be one organization, in both voices", () => {
    const twins: NodeView[] = [
      { id: "client:70592", kind: "organization", label: "FANUC AMERICA CORPORATION", tier: "tentative" },
      { id: "client:70593", kind: "organization", label: "FANUC AMERICA CORP", tier: "tentative" },
    ];
    const similar: LinkView = { from: "client:70592", to: "client:70593", relationship: "same_as", recordRef: FILING, tier: "tentative" };
    const { container } = draw([similar], { nodes: twins });
    const square = screen.getByRole("button", { name: "From FANUC AMERICA CORPORATION to FANUC AMERICA CORP, similar name, not confirmed to be one organization" });
    expect(container.querySelector('path[data-tier="dashed"]')).toBeTruthy();
    expect(container.querySelector('path[data-tier="solid"]')).toBeNull();
    fireEvent.mouseEnter(square);
    expect(within(card() as HTMLElement).getByText("Similar name, not confirmed to be one organization. No shared ID. Evidence: name match only.")).toBeTruthy();
    expect(screen.queryByText(/confirmed same as/)).toBeNull();
    cleanup();
    render(
      <WordingProvider value={{ plain: true, bill: false }}>
        <RecordProvider value={{ recordFor: stored, onRetry: () => {} }}>
          <MapProvider value={{ onSelectNode: vi.fn() }}>
            <div style={{ width: 1000, height: 600 }}><MapCanvasView nodes={twins} links={[similar]} /></div>
          </MapProvider>
        </RecordProvider>
      </WordingProvider>,
    );
    fireEvent.mouseEnter(screen.getByRole("button", { name: /similar name, not confirmed to be one organization/ }));
    expect(within(card() as HTMLElement).getByText("Similar name, not confirmed to be one organization. The forms give each its own ID; only the names match.")).toBeTruthy();
  });
});

describe("money as line weight (task 24b)", () => {
  it("a solid line is as thick as its own filing's dollars, in steps; no amount is the base width", () => {
    const { container } = draw([{ ...solid, filedUsd: 300000, filedKind: "income", filedFirm: 76855, filedClient: 70592 }, dashed]);
    const byTier = Object.fromEntries([...container.querySelectorAll<SVGPathElement>("path[data-tier]")].map((p) => [p.dataset.tier, p.style.strokeWidth]));
    expect(byTier).toEqual({ solid: "5", dashed: "2" });
    expect(within(screen.getByRole("group", { name: "Legend" })).getByText("Thicker line, firm to client only: more dollars reported. Thin: smaller or no amount reported.")).toBeTruthy();
  });

  it("a line that touches a bill, or lists a lobbyist, is base width whatever its filing reports: thickness would read as money spent on the bill", () => {
    const bill: NodeView = { id: "bill:s1367-119", kind: "bill", label: "S. 1367", tier: "tentative" };
    const lob: NodeView = { id: "lobbyist:1", kind: "lobbyist", label: "A LOBBYIST", tier: "tentative" };
    const money = { filedUsd: 2_000_000, filedKind: "income" as const, filedFirm: 76855, filedClient: 70592 };
    const onBill: LinkView = { ...solid, ...money, to: bill.id, relationship: "lobbied_on" };
    const orgOnBill: LinkView = { ...solid, ...money, from: "client:70592", to: bill.id, relationship: "lobbied_on", recordRef: "lda:00000000-0000-0000-0000-000000000301" };
    const listed: LinkView = { ...solid, ...money, to: lob.id, relationship: "lists_lobbyist", recordRef: "lda:00000000-0000-0000-0000-000000000302" };
    const { container } = draw([onBill, orgOnBill, listed], { nodes: [...nodes, bill, lob], selectedNodeId: "registrant:76855" });
    const widths = [...container.querySelectorAll<SVGPathElement>('path[data-tier="solid"]')].map((p) => p.style.strokeWidth);
    expect(widths).toEqual(["2", "2", "2"]);
  });
});

describe("the canvas reports how many nodes it draws (task 24b)", () => {
  it("counts the drawn boxes and the nodes merged into them, not folded or hidden ones", () => {
    const onShown = vi.fn();
    const orgs: NodeView[] = Array.from({ length: 8 }, (_, i) => ({ id: `client:${i + 1}`, kind: "organization", label: `ORG ${i + 1}`, tier: "tentative" }));
    const lines: LinkView[] = orgs.map((o, i) => ({ ...solid, to: o.id, recordRef: `lda:00000000-0000-0000-0000-0000000001${String(i).padStart(2, "0")}`, filedUsd: (i + 1) * 1000, filedKind: "income", filedFirm: 76855, filedClient: i + 1 }));
    render(
      <RecordProvider value={{ recordFor: stored, onRetry: () => {} }}>
        <MapProvider value={{ onSelectNode: () => {}, onShown }}>
          <div style={{ width: 1000, height: 600 }}><MapCanvasView nodes={[nodes[0] as NodeView, ...orgs]} links={lines} /></div>
        </MapProvider>
      </RecordProvider>,
    );
    expect(onShown).toHaveBeenLastCalledWith(7); // the firm and the top 6 of 8 organizations
    fireEvent.click(screen.getByRole("button", { name: "+ 2 more organizations" }));
    expect(onShown).toHaveBeenLastCalledWith(9);
  });
});

describe("the square's target (DESIGN.md: 44px touch targets)", () => {
  it("a lone line's square has a 44px target around its 10px square", () => {
    draw([solid]);
    const a = screen.getByRole("link", { name: "From DLA PIPER LLP (US) to FANUC AMERICA CORPORATION, hired, filed record" });
    expect([a.style.width, a.style.height]).toEqual(["44px", "44px"]);
  });
});

describe("an in-house box opens its own filing (review I2b)", () => {
  it("the In-house tag is a link to the self-filed filing, beside the box's button, not inside it", () => {
    const R: NodeView = { id: "registrant:76855", kind: "lobbying_firm", label: "DLA PIPER LLP (US)", tier: "tentative" };
    const C: NodeView = { id: "client:70592", kind: "organization", label: "FANUC AMERICA CORPORATION", tier: "tentative" };
    const own: LinkView = { ...solid, filedUsd: 200000, filedKind: "expenses", filedFirm: 76855, filedClient: 70592, selfFiled: true };
    draw([own], { nodes: [R, C] });
    const a = screen.getByRole("link", { name: "In-house filing for FANUC AMERICA CORPORATION. Opens the filing." });
    expect(a.getAttribute("href")).toBe(STORED_URL);
    expect(a.closest("button")).toBeNull();
    // T30a: the tag sat over a two-line name's kind line. The kind line now keeps the tag's room, at the box's foot.
    const b = screen.getByRole("button", { name: /^FANUC/ });
    expect(b.className).toContain("justify-between");
    const spacer = b.querySelector('[data-tag-room]');
    expect(spacer?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("dollars the model typed never reach the screen (review I3)", () => {
  it("a line's name carries the dollars of its own filing, on hired lines only, never the model's label", () => {
    const hired: LinkView = { ...solid, amountLabel: "$999 model words", filedUsd: 40000, filedKind: "income", filedFirm: 76855, filedClient: 70592 };
    const onBill: LinkView = { ...solid, to: "bill:s1367-119", relationship: "lobbied_on", amountLabel: "$40,000", filedUsd: 40000, filedKind: "income", filedFirm: 76855, filedClient: 70592 };
    const bill: NodeView = { id: "bill:s1367-119", kind: "bill", label: "S. 1367", tier: "tentative" };
    draw([hired, onBill], { nodes: [...nodes, bill] });
    expect(screen.getByRole("link", { name: "From DLA PIPER LLP (US) to FANUC AMERICA CORPORATION, hired, filed record, $40,000 income, whole filing" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "From DLA PIPER LLP (US) to S. 1367, lobbied on, filed record" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("$999");
  });

  it("an organization's box never shows the model's sublabel where a figure would sit", () => {
    const org: NodeView = { id: "client:1", kind: "organization", label: "AN ORG", sublabel: "$200,000 in Q2", tier: "tentative" };
    draw([], { nodes: [org] });
    const b = screen.getByRole("button", { name: /^AN ORG/ });
    expect(b.textContent).not.toContain("$200,000");
    expect(b.getAttribute("title")).not.toContain("$200,000");
  });
});

describe("a map a person can read (task 24a)", () => {
  const filed = { filedPeriod: "Q1 2026", filedDate: "2026-01-15", onBehalfOf: false, selfFiled: false } as const;
  const ids = (container: HTMLElement) => [...container.querySelectorAll("button[data-node-id]")].map((b) => b.getAttribute("data-node-id"));

  it("no words on the lines: each line has only its square, at its own spot", () => {
    const both: LinkView[] = [solid, { ...solid, to: "client:74403", recordRef: "lda:dd1167c8-bdd9-4b20-970d-a5c0523e07fc" }];
    const { container } = draw(both);
    const labels = container.querySelector(".react-flow__edgelabel-renderer")!;
    expect(labels.textContent).toBe("");
    const spots = [...labels.querySelectorAll<HTMLElement>("[style*='translate']")].map((e) => e.style.transform);
    expect(spots).toHaveLength(2);
    expect(new Set(spots).size).toBe(2);
    expect(within(screen.getByRole("group", { name: "Legend" })).getByText("Dollars on a box: only the filings drawn, whole filings, all issues")).toBeTruthy();
  });

  it("the organization's box carries the dollars its own filing reports, with their kind and how many filings (review I4)", () => {
    draw([{ ...solid, ...filed, filedUsd: 30000, filedKind: "income", filedFirm: 76855, filedClient: 70592 }]);
    expect(screen.getByRole("button", { name: /^FANUC/ }).textContent).toContain("$30,000 income, on the 1 filing shown here");
  });

  it("a box's figure is never cut short: it wraps, so its scope is always readable (Task 32 first commit)", () => {
    draw([{ ...solid, ...filed, filedUsd: 30000, filedKind: "income", filedFirm: 76855, filedClient: 70592 }]);
    const fig = [...screen.getByRole("button", { name: /^FANUC/ }).querySelectorAll("span")].find((e) => e.textContent?.startsWith("$30,000"))!;
    expect(fig.className).not.toMatch(/truncate|line-clamp/);
  });

  it("a box whose filings mix income and expenses says so", () => {
    const other: LinkView = { ...solid, ...filed, recordRef: "lda:00000000-0000-0000-0000-000000000099", filedUsd: 10000, filedKind: "expenses", filedFirm: 76855, filedClient: 70592, filedPeriod: "Q3 2025" };
    draw([{ ...solid, ...filed, filedUsd: 30000, filedKind: "income", filedFirm: 76855, filedClient: 70592 }, other]);
    expect(screen.getByRole("button", { name: /^FANUC/ }).textContent).toContain("$40,000 income and expenses, on the 2 filings shown here");
  });

  it("an organization that files for itself is one box tagged in-house, only on the filing's own flag", () => {
    const pin: NodeView[] = [
      { id: "registrant:401108841", kind: "lobbying_firm", label: "PINTEREST, INC.", tier: "tentative" },
      { id: "client:61226", kind: "organization", label: "PINTEREST, INC.", tier: "tentative" },
    ];
    const link = (selfFiled: boolean): LinkView => ({ ...solid, ...filed, from: pin[0]!.id, to: pin[1]!.id, filedFirm: 401108841, filedClient: 61226, selfFiled });
    const { container } = draw([link(true)], { nodes: pin });
    expect(ids(container)).toEqual(["client:61226"]);
    expect(container.querySelector('[data-node-id="client:61226"]')!.getAttribute("data-in-house")).toBe("true");
    cleanup();
    const two = draw([link(false)], { nodes: pin });
    expect(ids(two.container).sort()).toEqual(["client:61226", "registrant:401108841"]);
  });

  it("shows the top six organizations; '+ N more' shows the rest", () => {
    const firm = nodes[0]!;
    const orgs: NodeView[] = Array.from({ length: 8 }, (_, i) => ({ id: `client:${i + 1}`, kind: "organization", label: `ORG ${i + 1}`, tier: "tentative" }));
    const links = orgs.map((o, i): LinkView => ({ ...solid, ...filed, to: o.id, recordRef: `lda:00000000-0000-0000-0000-00000000000${i}`, filedUsd: (i + 1) * 1000, filedKind: "income", filedFirm: 76855, filedClient: i + 1 }));
    const { container } = draw(links, { nodes: [firm, ...orgs] });
    expect(container.querySelectorAll('button[data-kind="organization"]')).toHaveLength(6);
    const more = screen.getByRole("button", { name: "+ 2 more organizations" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(container.querySelectorAll('button[data-kind="organization"]')).toHaveLength(8);
  });

  it("lobbyists stay folded under their firm until it is chosen", () => {
    const lob: NodeView = { id: "lobbyist:1", kind: "lobbyist", label: "A LOBBYIST", tier: "tentative" };
    const listed: LinkView = { ...solid, to: lob.id, relationship: "lists_lobbyist" };
    const { container } = draw([solid, listed], { nodes: [...nodes, lob] });
    expect(ids(container)).not.toContain("lobbyist:1");
    expect(screen.getByRole("button", { name: /^DLA PIPER/ }).textContent).toContain("1 lobbyist");
    cleanup();
    const open = draw([solid, listed], { nodes: [...nodes, lob], selectedNodeId: "registrant:76855" });
    expect(ids(open.container)).toContain("lobbyist:1");
  });

  it("pointing at a box lights its lines and boxes and dims the rest; leaving puts it back", () => {
    const other: NodeView = { id: "registrant:1", kind: "lobbying_firm", label: "OTHER FIRM", tier: "tentative" };
    const { container } = draw([solid, { ...dashed, from: other.id }], { nodes: [...nodes, other] });
    const fanuc = screen.getByRole("button", { name: /^FANUC/ });
    // T30a: a box the map slides under a still pointer (after a tap re-ranks it) is not lit; only the pointer moving lights it.
    fireEvent.mouseEnter(fanuc);
    expect(screen.getByRole("button", { name: /^OTHER FIRM/ }).getAttribute("data-dim")).toBeNull();
    fireEvent.pointerMove(fanuc);
    expect(screen.getByRole("button", { name: /^DLA PIPER/ }).getAttribute("data-dim")).toBeNull();
    expect(screen.getByRole("button", { name: /^PATH ROBOTICS/ }).getAttribute("data-dim")).toBe("true");
    expect(screen.getByRole("button", { name: /^OTHER FIRM/ }).getAttribute("data-dim")).toBe("true");
    // Quality review 9: a dimmed box keeps its text at 4.5:1 (mute on panel), so it is dimmed by colour, never by opacity.
    expect(screen.getByRole("button", { name: /^OTHER FIRM/ }).className).toMatch(/\bborder-dim\b.*\btext-mute\b|\btext-mute\b.*\bborder-dim\b/);
    expect(screen.getByRole("button", { name: /^OTHER FIRM/ }).className).not.toMatch(/opacity-/);
    // the lit line stays at full strength and the other fades; widths stay, since width carries dollars (task 24b)
    const paths = [...container.querySelectorAll<SVGPathElement>("path[data-tier]")];
    expect(paths.map((p) => p.style.opacity).sort()).toEqual(["0.15", "1"]);
    expect(paths.map((p) => p.style.strokeWidth)).toEqual(["2", "2"]);
    fireEvent.mouseLeave(fanuc);
    expect(screen.getByRole("button", { name: /^PATH ROBOTICS/ }).getAttribute("data-dim")).toBeNull();
    fireEvent.focus(fanuc); // keyboard focus does the same
    expect(screen.getByRole("button", { name: /^OTHER FIRM/ }).getAttribute("data-dim")).toBe("true");
  });
});

describe("the end-of-stream re-rank glides (task 24b)", () => {
  const two: NodeView[] = [
    nodes[0] as NodeView,
    { id: "client:1", kind: "organization", label: "SMALL CO", tier: "tentative" },
    { id: "client:2", kind: "organization", label: "BIG CO", tier: "tentative" },
  ];
  const lines: LinkView[] = [1, 2].map((n) => ({ ...solid, to: `client:${n}`, recordRef: `lda:00000000-0000-0000-0000-00000000020${n}`, filedUsd: n * 100000, filedKind: "income", filedFirm: 76855, filedClient: n }));
  const view = (streaming: boolean) => (
    <RecordProvider value={{ recordFor: stored, onRetry: () => {} }}>
      <MapProvider value={{ onSelectNode: () => {}, streaming }}>
        <div style={{ width: 1000, height: 600 }}><MapCanvasView nodes={two} links={lines} /></div>
      </MapProvider>
    </RecordProvider>
  );

  it("when boxes already drawn move, the map settles: the lines hide while the boxes glide, then come back", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(view(true));
    expect(container.querySelector(".map-settling")).toBeNull(); // arrival order while it streams
    rerender(view(false)); // ranked by dollars: BIG CO moves above SMALL CO
    expect(container.querySelector(".map-settling")).not.toBeNull();
    act(() => vi.advanceTimersByTime(1000));
    expect(container.querySelector(".map-settling")).toBeNull();
    vi.useRealTimers();
  });
});

describe("a box's name comes from its filing where a solid line carries it (map re-review)", () => {
  it("the box, its title and the line's name use the filed names, not the model's label", () => {
    const typed: NodeView[] = [
      { id: "registrant:76855", kind: "lobbying_firm", label: "DLA ($9,000 for S. 1367)", tier: "tentative" },
      { id: "client:70592", kind: "organization", label: "FANUC paid $9,000", tier: "tentative" },
    ];
    const line: LinkView = { ...solid, filedFirm: 76855, filedClient: 70592, filedFirmName: "DLA PIPER LLP (US)", filedClientName: "FANUC AMERICA CORPORATION" };
    draw([line], { nodes: typed });
    expect(screen.getByRole("button", { name: /^DLA PIPER LLP \(US\)/ }).getAttribute("title")).not.toContain("$9,000");
    expect(screen.getByRole("link", { name: "From DLA PIPER LLP (US) to FANUC AMERICA CORPORATION, hired, filed record" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("$9,000");
  });
});

describe("Everyone's words on the map (Task 31)", () => {
  it("a box's figure, kind tag and title, and a line's accessible name, in plain words", () => {
    const line: LinkView = { ...solid, filedUsd: 30000, filedKind: "income", filedFirm: 76855, filedClient: 70592 };
    render(
      <RecordProvider value={{ recordFor: stored, onRetry: () => {} }}>
        <WordingProvider value={{ plain: true, bill: false }}>
          <MapProvider value={{ onSelectNode: () => {} }}>
            <div style={{ width: 1000, height: 600 }}><MapCanvasView nodes={nodes} links={[line]} /></div>
          </MapProvider>
        </WordingProvider>
      </RecordProvider>,
    );
    const box = screen.getByRole("button", { name: /^FANUC/ });
    expect(box.textContent).toContain("$30,000 paid to the firm, on the 1 form shown here");
    expect(box.textContent).toContain("Company or group");
    expect(box.getAttribute("title")).toContain("for all their lobbying in those quarters");
    expect(screen.getByRole("link", { name: /^From DLA PIPER LLP \(US\) to FANUC AMERICA CORPORATION, hired, filed record, \$30,000 paid to the firm, for all their lobbying that quarter$/ })).toBeTruthy();
  });
});

// Concern 6 (decision 039): one company's client records repeat a name, so every box and line gets a name of its own.
describe("unique accessible names on a map of same-name records", () => {
  // Test records only (never shown in the app): ids and filings stand in for one company's client records.
  const ref = (i: number) => `lda:00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
  const BILL = "bill:hr4346-117";
  const same: NodeView[] = [
    { id: BILL, kind: "bill", label: "H.R. 4346 CHIPS and Science Act", tier: "tentative" },
    { id: "client:1", kind: "organization", label: "ACME CORPORATION", tier: "tentative", rank: 1, familyForms: 7, familyRecords: 4, notDrawn: 0 },
    { id: "client:2", kind: "organization", label: "ACME CORPORATION", tier: "tentative", rank: 2, familyForms: 7, familyRecords: 4, notDrawn: 0 },
    { id: "client:3", kind: "organization", label: "ACME CORPORATION", tier: "tentative", rank: 3, familyForms: 7, familyRecords: 4, notDrawn: 1 },
    { id: "registrant:8", kind: "lobbying_firm", label: "FIRM EIGHT", tier: "tentative" },
    { id: "registrant:9", kind: "lobbying_firm", label: "FIRM NINE", tier: "tentative" },
  ];
  const line = (from: string, to: string, relationship: string, i: number, extra: Partial<LinkView> = {}): LinkView =>
    ({ from, to, relationship, recordRef: ref(i), tier: "ground_truth", filedPeriod: "Q4 2022", filedDate: "2023-01-20", ...extra }) as LinkView;
  const links: LinkView[] = [
    line("client:1", BILL, "lobbied_on", 1, { filedClient: 1 }),
    line("client:2", BILL, "lobbied_on", 2, { filedClient: 2 }),
    line("client:3", BILL, "lobbied_on", 3, { filedClient: 3 }),
    line("client:3", BILL, "lobbied_on", 4, { filedClient: 3 }),
    line("registrant:8", "client:2", "hired", 2, { filedClient: 2, filedFirm: 8 }),
    line("registrant:9", "client:3", "hired", 3, { filedClient: 3, filedFirm: 9 }),
    { from: "client:1", to: "client:2", relationship: "same_as", recordRef: ref(2), tier: "tentative" },
    { from: "client:2", to: "client:3", relationship: "same_as", recordRef: ref(3), tier: "tentative" },
  ];

  it("no two boxes and no two lines share an accessible name; a repeated name adds the record id", () => {
    draw(links, { nodes: same, recordFor: () => ({ url: "https://lda.gov/x" }) });
    const map = document.querySelector(".react-flow") as HTMLElement;
    const names = [...within(map).queryAllByRole("button"), ...within(map).queryAllByRole("link")].map((el) => el.getAttribute("aria-label") ?? el.textContent ?? "");
    expect(names.length).toBeGreaterThan(10);
    expect(new Set(names).size).toBe(names.length);
    expect(screen.getByRole("button", { name: /^ACME CORPORATION, client record 2/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "From ACME CORPORATION (client record 1) to ACME CORPORATION (client record 2), similar name, not confirmed to be one organization" })).toBeTruthy();
    // Two lines from one record to the bill differ by their filing.
    expect(screen.getByRole("link", { name: `From ACME CORPORATION (client record 3) to H.R. 4346 CHIPS and Science Act, lobbied on, filed record, Q4 2022, form ending ${ref(4).slice(-8)}` })).toBeTruthy();
  });

  // Ruling 6 (decision 039; rule 3): the dashed similar-name line opens the near-match choice, by keyboard, for display only.
  const withSimilar = (decided: ReadonlyMap<string, "confirm" | "reject">, decide = vi.fn(async () => {})) => {
    render(
      <RecordProvider value={{ recordFor: () => null, onRetry: () => {} }}>
        <MapProvider value={{ onSelectNode: () => {}, similar: { decided, decide } }}>
          <div style={{ width: 1000, height: 600 }}><MapCanvasView nodes={same} links={links} /></div>
        </MapProvider>
      </RecordProvider>,
    );
    return decide;
  };
  const SIMILAR_1_2 = "From ACME CORPORATION (client record 1) to ACME CORPORATION (client record 2), similar name, not confirmed to be one organization";

  it("focusing a similar-name line's square opens its choice; a button press sends the person's answer for that line", async () => {
    const decide = withSimilar(new Map());
    act(() => screen.getByRole("button", { name: SIMILAR_1_2 }).focus());
    const choice = screen.getByRole("group", { name: "Is this one organization?" });
    const confirm = within(choice).getByRole("button", { name: "Same organization" });
    expect(within(choice).getByRole("button", { name: "Not the same" })).toBeTruthy();
    act(() => confirm.focus()); // Tab into the receipt keeps it open
    expect(screen.queryByRole("group", { name: "Is this one organization?" })).not.toBeNull();
    await act(async () => fireEvent.click(confirm));
    expect(decide).toHaveBeenCalledWith(expect.objectContaining({ from: "client:1", to: "client:2", relationship: "same_as" }), "confirm");
  });

  it("a confirmed line stays dashed and says the person marked it, for display only; a rejected one is hidden, both boxes kept", () => {
    withSimilar(new Map([["client:1|client:2", "confirm"], ["client:2|client:3", "reject"]]));
    const marked = screen.getByRole("button", { name: /^From ACME CORPORATION \(client record 1\) to ACME CORPORATION \(client record 2\), similar name.*You marked these as one organization, for this map's display only/ });
    act(() => marked.focus());
    expect(screen.getByText(/No shared ID: each client record keeps its own box/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Same organization" })).toBeNull();
    expect(screen.queryByRole("button", { name: /client record 2\) to ACME CORPORATION \(client record 3\), similar name/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: /^ACME CORPORATION, client record/ })).toHaveLength(3);
  });

  it("a line hidden by Not the same is announced in a polite live region, naming both boxes; both boxes stay", () => {
    const decide = vi.fn(async () => {});
    const view = (decided: ReadonlyMap<string, "confirm" | "reject">) => (
      <RecordProvider value={{ recordFor: () => null, onRetry: () => {} }}>
        <MapProvider value={{ onSelectNode: () => {}, similar: { decided, decide } }}>
          <div style={{ width: 1000, height: 600 }}><MapCanvasView nodes={same} links={links} /></div>
        </MapProvider>
      </RecordProvider>
    );
    const { rerender, container } = render(view(new Map()));
    const live = container.querySelector('[aria-live="polite"][data-similar-announce]');
    expect(live?.textContent).toBe("");
    rerender(view(new Map([["client:1|client:2", "reject"]])));
    expect(live?.textContent).toBe("Line hidden: you said ACME CORPORATION (client record 1) and ACME CORPORATION (client record 2) are not the same. Both boxes stay on the map.");
    expect(screen.getAllByRole("button", { name: /^ACME CORPORATION, client record/ })).toHaveLength(3);
  });

  it("the family's last drawn box says its forms across its records and how many are not drawn, and its name points to that note (rules I6)", () => {
    draw(links, { nodes: same });
    const note = screen.getByText("7 forms across 4 records with similar names; 1 not drawn");
    const box = screen.getByRole("button", { name: /^ACME CORPORATION, client record 3/ });
    expect(box.getAttribute("aria-describedby")).toBe(note.id);
    expect(document.querySelectorAll("[data-family-note]")).toHaveLength(1);
  });

  it("a family drawn whole still says its forms across its records, once, on its last box (rules I6)", () => {
    draw(links, { nodes: same.map((n) => (n.id === "client:3" ? { ...n, notDrawn: 0, familyRecords: 3 } : n.familyRecords ? { ...n, familyRecords: 3 } : n)) });
    expect(screen.getByText("7 forms across 3 records with similar names")).toBeTruthy();
    expect(document.querySelectorAll("[data-family-note]")).toHaveLength(1);
  });
});

describe("a box's name and kind line (Task 30b, d and g)", () => {
  const LONG = "NATIONAL ASSOCIATION OF INDEPENDENT RECORD LABELS AND MUSIC PUBLISHERS OF THE UNITED STATES";
  const org: NodeView = { id: "client:9", kind: "organization", label: LONG, tier: "tentative" };

  it("the name never shrinks below two lines, and the full name is the accessible name and the hover title", () => {
    draw([], { nodes: [org] });
    const b = screen.getByRole("button", { name: new RegExp(`^${LONG}`) });
    const name = b.querySelector("[data-box-name]")!;
    expect(name.className).toContain("line-clamp-2");
    expect(name.className).toContain("shrink-0");
    expect(b.getAttribute("title")?.startsWith(LONG)).toBe(true);
  });

  it("a name cut short shows in full beside the box on keyboard focus; a name that fits shows nothing extra", () => {
    const tall = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get() { return (this as HTMLElement).hasAttribute("data-box-name") && this.textContent?.startsWith("NATIONAL") ? 48 : 0; } });
    try {
      draw([], { nodes: [org, { id: "client:8", kind: "organization", label: "ACME", tier: "tentative" }] });
      const full = document.querySelectorAll("[data-full-name]");
      expect(full).toHaveLength(1);
      expect(full[0]!.textContent).toBe(LONG);
      expect(full[0]!.getAttribute("aria-hidden")).toBe("true"); // the button's own name already carries it
      expect(full[0]!.className).toContain("peer-focus-visible:block");
    } finally {
      if (tall) Object.defineProperty(HTMLElement.prototype, "scrollHeight", tall);
    }
  });

  it("an in-house box's kind line stays on one line beside its tag", () => {
    const R: NodeView = { id: "registrant:76855", kind: "lobbying_firm", label: "DLA PIPER LLP (US)", tier: "tentative" };
    const C: NodeView = { id: "client:70592", kind: "organization", label: "FANUC AMERICA CORPORATION", tier: "tentative" };
    draw([{ ...solid, filedUsd: 200000, filedKind: "expenses", filedFirm: 76855, filedClient: 70592, selfFiled: true }], { nodes: [R, C] });
    const row = screen.getByRole("button", { name: /^FANUC/ }).querySelector("[data-kind-row]")!;
    expect(row.className).toContain("whitespace-nowrap");
  });
});

describe("a panel figure shown on the map (Task 30b, item 6)", () => {
  const OTHER = "lda:dd1167c8-bdd9-4b20-970d-a5c0523e07fc";
  const three: NodeView[] = [nodes[0]!, nodes[1]!, { id: "client:9", kind: "organization", label: "OTHER CO", tier: "tentative" }];
  const lines: LinkView[] = [solid, { ...solid, to: "client:9", recordRef: OTHER }];
  const show = (refs: string[], onClearFigure = vi.fn()) => {
    render(
      <MapProvider value={{ onSelectNode: () => {}, figure: { key: "k", refs: refs as `lda:${string}`[], what: "$740,000, Reported" }, onClearFigure }}>
        <div style={{ width: 1000, height: 600 }}><MapCanvasView nodes={three} links={lines} /></div>
      </MapProvider>,
    );
    return onClearFigure;
  };

  it("lights the boxes its filings' lines join, dims the rest, and says what is shown", () => {
    const clear = show([FILING]);
    expect(screen.getByRole("button", { name: /^OTHER CO/ }).getAttribute("data-dim")).toBe("true");
    expect(screen.getByRole("button", { name: /^FANUC/ }).getAttribute("data-dim")).toBeNull();
    expect(screen.getByRole("button", { name: /^DLA PIPER/ }).getAttribute("data-dim")).toBeNull();
    expect(document.querySelector("[data-figure-line]")?.textContent).toBe("Shown on the map: All 1 filing behind $740,000, Reported, as 1 line joining 2 boxes. Esc clears.");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(clear).toHaveBeenCalled();
  });

  it("a figure whose filings are not drawn dims nothing", () => {
    show(["lda:00000000-0000-0000-0000-000000000000"]);
    expect(screen.getByRole("button", { name: /^OTHER CO/ }).getAttribute("data-dim")).toBeNull();
    expect(document.querySelector("[data-figure-line]")?.textContent).toBe("The 1 filing behind $740,000, Reported is not drawn on this map.");
  });
});
