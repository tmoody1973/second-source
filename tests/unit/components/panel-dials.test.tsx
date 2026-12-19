// @vitest-environment jsdom
// Task 23: the dials (mockup 01: From / To, Minimum amount). Real labelled inputs; they always say what they leave out, and
// offer Reset. Radius Advocacy's real 2026 rows; the counts match tests/unit/panel/dials.test.ts.
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PanelDials } from "@/components/workspace/PanelDials";
import type { RecordRef } from "@/lib/domain";
import { OPEN_DIALS, type Dials } from "@/lib/panel/dials";
import { factRows } from "@/lib/panel/rows";
import { WordingProvider } from "@/lib/plain/wording-context";
import type { SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";
import type { PanelRows } from "@/lib/stream/events";
import { expectNoAxeViolations } from "./evidence/helpers";

afterEach(cleanup);

const read = (p: string) => JSON.parse(readFileSync(`tests/fixtures/${p}`, "utf8")) as LdaFiling[];
const rec = (f: LdaFiling): SourceRecord => ({ ref: `lda:${f.filing_uuid}` as RecordRef, source: "lda", nativeId: f.filing_uuid, url: "https://lda.gov/x", fetchedAt: "2026-12-14T00:00:00.000Z", payload: f });
const ROWS: PanelRows = { nodeId: "registrant:400599826", rows: factRows(read("lda/radius-400599826.json").map(rec)), cut: null, plain: false };

const draw = (dials: Dials, o: { plain?: boolean; rows?: PanelRows } = {}) => {
  const onChange = vi.fn();
  const r = render(
    <WordingProvider value={{ plain: o.plain ?? false, bill: false }}>
      <PanelDials data={o.rows ?? ROWS} dials={dials} onChange={onChange} />
    </WordingProvider>,
  );
  return { onChange, ...r };
};

describe("PanelDials", () => {
  it("open: the date range shows the filings' own first and last posting, nothing is left out, and Reset has nothing to do", () => {
    draw(OPEN_DIALS);
    expect((screen.getByLabelText("Posted from") as HTMLInputElement).value).toBe("2026-04-16");
    expect((screen.getByLabelText("Posted to") as HTMLInputElement).value).toBe("2026-10-20");
    expect(screen.getByText("Showing all 57 filings.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Reset" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a new start date is passed up; clearing it opens that end", () => {
    const { onChange } = draw(OPEN_DIALS);
    fireEvent.change(screen.getByLabelText("Posted from"), { target: { value: "2026-07-01" } });
    expect(onChange).toHaveBeenLastCalledWith({ ...OPEN_DIALS, from: "2026-07-01" });
    fireEvent.change(screen.getByLabelText("Posted from"), { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith(OPEN_DIALS);
  });

  it("says what a start date leaves out, and Reset opens every dial", () => {
    const { onChange } = draw({ ...OPEN_DIALS, from: "2026-07-01" });
    expect(screen.getByText("Showing 38 of 57 filings. Left out: 19 posted before 2026-07-01.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(onChange).toHaveBeenLastCalledWith(OPEN_DIALS);
  });

  it("the amount slider steps through the filed amounts and says what it leaves out", () => {
    const { onChange, rerender } = draw(OPEN_DIALS);
    const slider = screen.getByRole("slider", { name: /Minimum amount/ }) as HTMLInputElement;
    expect(slider.getAttribute("aria-valuetext")).toBe("none");
    fireEvent.change(slider, { target: { value: "5" } });
    expect(onChange).toHaveBeenLastCalledWith({ ...OPEN_DIALS, minAmount: 60000 });
    rerender(
      <WordingProvider value={{ plain: false, bill: false }}>
        <PanelDials data={ROWS} dials={{ ...OPEN_DIALS, minAmount: 60000 }} onChange={onChange} />
      </WordingProvider>,
    );
    expect(screen.getByText("Minimum amount: $60,000")).toBeTruthy();
    expect(screen.getByText("Showing 3 of 57 filings. Left out: 1 with no amount; 53 under $60,000.")).toBeTruthy();
  });

  // Review I2: an amendment left out by the dates took the place of a report that is not in the rows, so the line says so.
  it("says when amendments it leaves out replaced reports that are not shown", () => {
    draw({ ...OPEN_DIALS, to: "2026-06-30" });
    expect(screen.getByRole("status").textContent).toMatch(/ 2 of these are amendments; the reports they replaced are not shown\.$/);
  });

  it("nothing left: no records found for these dates and amounts", () => {
    draw({ ...OPEN_DIALS, from: "2027-01-01" });
    expect(screen.getByText("No records found for these dates and amounts.")).toBeTruthy();
  });

  it("a bill or a lobbyist gets no amount dial: their whole-filing amounts are not theirs", () => {
    draw(OPEN_DIALS, { rows: { ...ROWS, nodeId: "bill:s1367-119" } });
    expect(screen.queryByRole("slider")).toBeNull();
    cleanup();
    draw(OPEN_DIALS, { rows: { ...ROWS, nodeId: "lobbyist:1" } });
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("Everyone's words", () => {
    draw({ ...OPEN_DIALS, minAmount: 60000 }, { plain: true });
    expect(screen.getByText("Only amounts of at least $60,000")).toBeTruthy();
    expect(screen.getByText("Showing 3 of 57 forms. Left out: 1 with no dollar amount; 53 under $60,000.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show everything" })).toBeTruthy();
  });

  it("has no axe violations", async () => {
    const { container } = draw({ ...OPEN_DIALS, from: "2026-07-01" });
    await expectNoAxeViolations(container);
  });

  // Review I1: when the server sent only the most recent filings, every line says so, the empty one included.
  it("a cut panel: all three lines name the most recent sent and the total on record", () => {
    const cut = { ...ROWS, cut: { shown: 57, total: 120 } };
    draw(OPEN_DIALS, { rows: cut });
    expect(screen.getByText("Showing all 57 filings, the most recent of 120 on record.")).toBeTruthy();
    cleanup();
    draw({ ...OPEN_DIALS, from: "2026-07-01" }, { rows: cut });
    expect(screen.getByText("Showing 38 of the 57 most recent of 120 filings on record. Left out: 19 posted before 2026-07-01.")).toBeTruthy();
    cleanup();
    draw({ ...OPEN_DIALS, from: "2027-01-01" }, { rows: cut });
    expect(screen.getByText("No records found for these dates and amounts in the 57 most recent of 120 filings on record.")).toBeTruthy();
  });
});


describe("PanelDials, what the dials do not cover (T30a, review M1 and M3)", () => {
  it("says a kept form repeats the amount of one left out, which counts once over all the filings", () => {
    const [a, b] = ["lda:f589b972-1edf-43a7-a5af-dcc93f09e091", "lda:e694f503-df57-4f74-90e0-32ed7488135d"];
    const rows = { ...ROWS, rows: ROWS.rows.map((r) => (r.ref === a ? { ...r, date: "2026-07-10" } : r.ref === b ? { ...r, date: "2026-07-25" } : r)) };
    draw({ ...OPEN_DIALS, from: "2026-07-16" }, { rows });
    expect(screen.getByRole("status").textContent).toContain(" 1 filing shown repeats the amount of one left out; over all the filings that amount counts once.");
  });

  it("says, under a dial, that it changes the counted figures and not the leads or sources", () => {
    draw({ ...OPEN_DIALS, from: "2026-07-01" });
    expect(screen.getByText("These change the counted figures. Leads and sources still show every filing.")).toBeTruthy();
    cleanup();
    draw(OPEN_DIALS);
    expect(screen.queryByText(/still show every/)).toBeNull();
  });

  it("Everyone reads the left-out dates the way people say them", () => {
    draw({ ...OPEN_DIALS, from: "2026-07-01" }, { plain: true });
    expect(screen.getByText("Showing 38 of 57 forms. Left out: 19 posted before Jul 1, 2026.")).toBeTruthy();
  });
});
