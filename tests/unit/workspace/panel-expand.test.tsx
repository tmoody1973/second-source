// @vitest-environment jsdom
// Task 23 in the workspace: the dials count the panel's rows again with no request, and Expand opens the same panel large as a
// dialog, keeping its tab, its dials and its scroll; Esc, a click outside or "Back to map" closes it and focus goes back.
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Workspace } from "@/components/workspace/Workspace";
import type { RecordRef } from "@/lib/domain";
import { panelFigures } from "@/lib/panel/statements";
import { factRows } from "@/lib/panel/rows";
import type { SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";
import { encodeEvent, type StreamEvent } from "@/lib/stream/events";
import { installReactFlowShims } from "../components/rf-shims";

beforeAll(installReactFlowShims);
afterEach(cleanup);

const NODE = "registrant:400599826";
const filings = JSON.parse(readFileSync("tests/fixtures/lda/radius-400599826.json", "utf8")) as LdaFiling[];
const rec = (f: LdaFiling): SourceRecord => ({ ref: `lda:${f.filing_uuid}` as RecordRef, source: "lda", nativeId: f.filing_uuid, url: "https://lda.gov/x", fetchedAt: "2026-12-14T00:00:00.000Z", payload: f });
const ROWS = factRows(filings.map(rec));
const FIGURES = panelFigures(NODE, ROWS)!;

const EVENTS: StreamEvent[] = [
  ...FIGURES.text.split("\n").filter((l) => l.trim() !== "").map((text): StreamEvent => ({ type: "statements", target: "panel", text: `${text}\n` })), // one statement an event, as the server sends them
  { type: "panel_rows", nodeId: NODE, rows: ROWS, cut: null, plain: false },
  { type: "done" },
];

async function open() {
  const fetchMock = vi.fn(async () => new Response(EVENTS.map(encodeEvent).join(""), { status: 200, headers: { "x-investigation-id": "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11" } }));
  vi.stubGlobal("fetch", fetchMock);
  render(<Workspace />);
  fireEvent.change(screen.getByRole("combobox", { name: "Viewing as" }), { target: { value: "reporter" } });
  fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: "Radius Advocacy" } });
  fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
  await waitFor(() => expect(screen.getByLabelText("Posted from")).toBeTruthy());
  return fetchMock;
}

const tile = (label: string) => screen.getAllByText(label)[0]!.closest("div")!.textContent ?? "";

describe("the dials in the workspace", () => {
  it("a start date counts every figure again in the browser, with no request; Reset brings them back", async () => {
    const fetchMock = await open();
    const before = tile("Reported income and expenses");
    expect(before).toContain("$2,130,000");
    fireEvent.change(screen.getByLabelText("Posted from"), { target: { value: "2026-07-01" } });
    await waitFor(() => expect(tile("Reported income and expenses")).toContain("$1,450,000"));
    expect(screen.getByText("Showing 38 of 57 filings. Left out: 19 posted before 2026-07-01.")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1); // the ask itself, nothing more
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    await waitFor(() => expect(tile("Reported income and expenses")).toContain("$2,130,000"));
  });

  it("nothing left: the figures go and the panel says no records found for these dates and amounts", async () => {
    await open();
    fireEvent.change(screen.getByLabelText("Posted from"), { target: { value: "2026-10-21" } });
    await waitFor(() => expect(screen.getByText("No records found for these dates and amounts.")).toBeTruthy());
    expect(screen.queryByText("Reported income and expenses")).toBeNull();
  });
});

describe("Expand", () => {
  it("opens the same panel as a dialog: tab, dials and scroll kept, no request; Esc closes and focus returns to Expand", async () => {
    const fetchMock = await open();
    fireEvent.click(screen.getByRole("tab", { name: "Timeline" }));
    fireEvent.change(screen.getByLabelText("Posted from"), { target: { value: "2026-07-01" } });
    const scroller = screen.getByTestId("panel-scroll");
    scroller.scrollTop = 120;
    const expand = screen.getByRole("button", { name: "Expand" });
    expand.focus();
    fireEvent.click(expand);

    const dialog = screen.getByRole("dialog", { name: /Side panel/ });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByRole("tab", { name: "Timeline" }).getAttribute("aria-selected")).toBe("true");
    expect((screen.getByLabelText("Posted from") as HTMLInputElement).value).toBe("2026-07-01");
    expect(screen.getByTestId("panel-scroll").scrollTop).toBe(120);
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(screen.getByRole("region", { name: "Map" }).closest("[inert]")).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Expand" }));
    expect(screen.getByRole("region", { name: "Map" }).closest("[inert]")).toBeNull();
    expect(screen.getByRole("tab", { name: "Timeline" }).getAttribute("aria-selected")).toBe("true");
  });

  it("Back to map closes it, and so does a press outside it", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Expand" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to map" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Expand" }));

    fireEvent.click(screen.getByRole("button", { name: "Expand" }));
    act(() => void fireEvent.pointerDown(screen.getByTestId("panel-backdrop")));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Tab from the last control wraps to the first, inside the dialog", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Expand" }));
    const dialog = screen.getByRole("dialog");
    const focusable = [...dialog.querySelectorAll<HTMLElement>("button:not([disabled]), input, [href], [tabindex='0']")].filter((e) => !e.closest("[hidden]"));
    focusable.at(-1)!.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(focusable[0]);
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(focusable.at(-1));
  });
});
