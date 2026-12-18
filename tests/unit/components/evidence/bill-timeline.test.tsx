// @vitest-environment jsdom
// The bill card (BillTimeline): what the bill is, who introduced it and signed on, where it is in the process, and the
// lobbying forms that name it per quarter. Props from the real S. 1367 and S. 2455 records through lib/bill/card.ts.
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BillTimeline } from "@/components/evidence/BillTimeline";
import { billCard } from "@/lib/bill/card";
import type { RecordRef } from "@/lib/domain";
import type { BillTimelineProps } from "@/lib/openui/bill-schema";
import type { FactRow } from "@/lib/panel/facts";
import { WordingProvider } from "@/lib/plain/wording-context";
import { RecordProvider } from "@/lib/records/record-context";
import { getBill, type CongressBill } from "@/lib/sources/congress";
import { expectNoAxeViolations } from "./helpers";

const SEARCHED = ['"S. 1367"', '"S.1367"', '"S 1367"', '"NO FAKES Act"'];

afterEach(cleanup);

const route = (rec: Record<string, unknown>) => async (u: URL | RequestInfo) => {
  const p = new URL(String(u)).pathname;
  const part = p.endsWith("/actions") ? rec.actions : p.endsWith("/cosponsors") ? rec.cosponsors : p.endsWith("/committees") ? rec.committees : p.endsWith("/summaries") ? rec.summaries : p.endsWith("/titles") ? { titles: [], pagination: { count: 0 } } : rec.bill;
  return new Response(JSON.stringify(part));
};
async function bill(n: string, num: number): Promise<CongressBill> {
  vi.stubEnv("CONGRESS_API_KEY", "test-key-not-real");
  const r = await getBill({ congress: 119, type: "s", number: num }, { fetchImpl: route(JSON.parse(readFileSync(`tests/fixtures/congress/${n}.json`, "utf8"))) as typeof fetch });
  vi.unstubAllEnvs();
  if (r.status !== "ok") throw new Error("expected ok");
  return r.rows[0] as CongressBill;
}
const row = (ref: string, period: string | null, key: number | null): FactRow => ({
  ref: ref as RecordRef, date: "2026-07-20", year: 2026, period, periodKey: key, typeCode: "Q2", typeWords: "Report", noActivity: false, replaces: 0,
  firm: { id: 1, name: "F" }, client: { id: 2, name: "C" }, amountUsd: null, amountKind: null, onBehalfOf: false, lobbyists: [],
});
const ROWS = [row("lda:a", "Q2 2026", 20262), row("lda:b", "Q2 2026", 20262), row("lda:c", "Q3 2026", 20263), row("lda:e", null, null)];

let NOFAKES: BillTimelineProps;
let TRAIN: BillTimelineProps;
beforeAll(async () => {
  NOFAKES = billCard({ nodeId: "bill:s1367-119", result: { status: "ok", bill: await bill("s1367-119", 1367), fetchedAt: "2026-12-17T10:00:00.000Z" }, lobbying: { status: "ok", rows: ROWS, searched: SEARCHED }, today: "2026-12-17" });
  TRAIN = billCard({ nodeId: "bill:s2455-119", result: { status: "ok", bill: await bill("s2455-119", 2455), fetchedAt: "2026-12-17T10:00:00.000Z" }, lobbying: { status: "ok", rows: [], searched: SEARCHED }, today: "2026-12-17" });
});

const draw = (p: BillTimelineProps, plain = false) =>
  render(
    <WordingProvider value={{ plain, bill: true }}>
      <BillTimeline {...p} />
    </WordingProvider>,
  );

describe("BillTimeline", () => {
  it("heads with the number and title, Congress's own summary with its version, and links the bill on Congress.gov", async () => {
    const { container } = draw(NOFAKES);
    expect(screen.getByRole("heading", { level: 3, name: /NO FAKES Act of 2025/i })).toBeTruthy();
    expect(screen.getAllByText(/S\. 1367/, { selector: "p" })[0]).toBeTruthy();
    expect(screen.getByText(/This bill creates a federal intellectual property right/)).toBeTruthy();
    expect(screen.getByText(/Congressional Research Service/).textContent).toMatch(/Introduced in Senate/);
    const link = screen.getByRole("link", { name: /S\. 1367 on Congress\.gov/ });
    expect(link.getAttribute("href")).toBe("https://www.congress.gov/bill/119th-congress/senate-bill/1367");
    await expectNoAxeViolations(container);
  });

  it("S. 2455: says Congress hasn't published a summary yet", () => {
    draw(TRAIN, true);
    expect(screen.getByText("Congress hasn't published a summary yet.")).toBeTruthy();
  });

  it("the sponsor with photo by bioguide id; a photo that fails to load falls back to no photo", () => {
    draw(TRAIN, true);
    const img = screen.getByRole("img", { name: "Photo of Sen. Peter Welch" });
    expect(img.getAttribute("src")).toBe("https://unitedstates.github.io/images/congress/225x275/W000800.jpg");
    expect(screen.getByText("Democrat, Vermont")).toBeTruthy();
    fireEvent.error(img);
    expect(screen.queryByRole("img", { name: "Photo of Sen. Peter Welch" })).toBeNull();
    expect(screen.getByText("No photo")).toBeTruthy();
  });

  it("co-sponsors: count and party split, and a list that opens with the date each signed on", () => {
    draw(TRAIN, true);
    expect(screen.getByText("3 co-sponsors")).toBeTruthy();
    expect(screen.getByText("1 Democrat · 2 Republicans")).toBeTruthy();
    const toggle = screen.getByRole("button", { name: /Show the 3 co-sponsors/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const list = screen.getByRole("list", { name: "Co-sponsors" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(within(list).getByText("Sen. Marsha Blackburn")).toBeTruthy();
    expect(within(list).getAllByText(/Signed on Jul 24, 2025/)).toHaveLength(3);
  });

  it("marks a withdrawn co-sponsor, and leaves them out of the count", () => {
    const p = { ...TRAIN, cosponsors: TRAIN.cosponsors?.map((c, i) => (i === 1 ? { ...c, withdrawn: "2025-09-02" } : c)) };
    draw(p, true);
    expect(screen.getByText("2 co-sponsors")).toBeTruthy();
    expect(screen.getByText(/1 withdrew/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Show the 2 co-sponsors/ }));
    expect(screen.getByText(/Withdrew Sep 2, 2025/)).toBeTruthy();
  });

  it("the track: six steps, you are here at the committee, and each step opens its action, date and meaning", () => {
    draw(TRAIN, true);
    const track = screen.getByRole("list", { name: "Where the bill is" });
    const steps = within(track).getAllByRole("button");
    expect(steps.map((b) => b.textContent)).toEqual([
      expect.stringContaining("Introduced"), expect.stringContaining("In committee"), expect.stringContaining("Passed the Senate"),
      expect.stringContaining("Passed the House"), expect.stringContaining("Sent to the President"), expect.stringContaining("Became law"),
    ]);
    expect(steps[1]?.textContent).toMatch(/You are here/i);
    expect(steps[1]?.getAttribute("aria-expanded")).toBe("true");
    const detail = screen.getByRole("region", { name: /In committee/ });
    expect(detail.textContent).toContain("Read twice and referred to the Committee on the Judiciary.");
    expect(detail.textContent).toContain("Jul 24, 2025");
    expect(detail.textContent).toContain("A Senate committee has the bill.");
    fireEvent.click(steps[0] as HTMLElement);
    expect(steps[0]?.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("region", { name: /Introduced/ }).textContent).toContain("Introduced in Senate");
    expect(screen.getByText("In a Senate committee since Jul 24, 2025")).toBeTruthy();
  });

  // T30a: six labels in six columns collided in the 480px panel ("Introduced" ran under its neighbour and off the edge). The
  // steps stack as a list in a narrow card and lie in a row only from the @xl container width (the expanded panel) up.
  it("the track is a column in a narrow card and a row only in a wide one", () => {
    draw(TRAIN, true);
    const track = screen.getByRole("list", { name: "Where the bill is" });
    expect(track.className).toMatch(/(^| )flex-col( |$)/);
    expect(track.className).toContain("@xl:grid");
    const first = within(track).getAllByRole("button")[0] as HTMLElement;
    expect(first.className).toContain("@xl:flex-col");
    expect(first.className).toMatch(/(^| )flex-row( |$)/);
  });

  it("reporter wording: official terms and the record's dates", () => {
    draw(TRAIN, false);
    expect(screen.getByText("D-VT")).toBeTruthy();
    expect(screen.getByText("In committee (Senate) since 2025-07-24")).toBeTruthy();
  });

  it("lobbying bars: forms per quarter, counted in code, with the coverage stated; never worded as affecting the bill", () => {
    draw(NOFAKES, false);
    const bars = screen.getByRole("list", { name: /forms per quarter/i });
    expect(within(bars).getAllByRole("listitem").map((l) => l.textContent)).toEqual([expect.stringMatching(/Q2 2026.*2/), expect.stringMatching(/Q3 2026.*1/)]);
    const fig = screen.getByRole("figure");
    expect(fig.textContent).toMatch(/all 4 filings on record that name S\. 1367 in the 119th Congress/);
    expect(fig.textContent).toMatch(/found by searching lda\.gov for "S\. 1367", "S\.1367", "S 1367", "NO FAKES Act"/);
    expect(fig.textContent).not.toMatch(/most recent/);
    expect(fig.textContent).toMatch(/1 form names no quarter/);
    expect(fig.textContent).not.toMatch(/\b(influence|for the bill|against|because|pushed)\b/i);
  });

  it("Congress.gov did not answer: the card says so and keeps the number, the link and the bars", () => {
    const p = billCard({ nodeId: "bill:s1367-119", result: { status: "could_not_check" }, lobbying: { status: "ok", rows: ROWS, searched: SEARCHED }, today: "2026-12-17" });
    draw(p, true);
    expect(screen.getByRole("status").textContent).toMatch(/Congress\.gov did not answer/);
    expect(screen.getByRole("link", { name: /S\. 1367 on Congress\.gov/ })).toBeTruthy();
    expect(screen.getByRole("list", { name: /forms per quarter/i })).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Where the bill is" })).toBeNull();
  });

  it("Congress.gov has no such bill: no records found", () => {
    draw(billCard({ nodeId: "bill:s1367-119", result: { status: "none" }, lobbying: { status: "ok", rows: [], searched: SEARCHED }, today: "2026-12-17" }), false);
    expect(screen.getByText(/No records found on Congress\.gov/)).toBeTruthy();
  });

  it("when the whole set could not be read: no bars, and the card says why (the S. 1367 spike, 2026-12-17)", () => {
    const at = (lobbying: Parameters<typeof billCard>[0]["lobbying"], plain: boolean) => {
      cleanup();
      draw(billCard({ nodeId: "bill:s1367-119", result: { status: "none" }, lobbying, today: "2026-12-17" }), plain);
      expect(screen.queryByRole("list", { name: /forms per quarter/i })).toBeNull();
      return screen.getByRole("figure").textContent ?? "";
    };
    expect(at({ status: "not_counted", reason: "partial" }, false)).toMatch(/more filings name S\. 1367 than one search reads.*no bars are drawn from a partial list/i);
    expect(at({ status: "not_counted", reason: "rate_limited", retryAfterSec: 40 }, false)).toMatch(/lda\.gov asked the app to wait.*40 seconds/i);
    expect(at({ status: "not_counted", reason: "could_not_check" }, true)).toMatch(/lda\.gov did not answer/i);
    expect(at({ status: "not_counted", reason: "late" }, false)).toMatch(/still being counted.*open this panel again/i);
    // Fix 4b (2026-12-18): Congress.gov failed, not lda.gov; the card says which.
    const noRecord = at({ status: "not_counted", reason: "bill_record" }, false);
    expect(noRecord).toMatch(/Congress\.gov did not answer/);
    expect(noRecord).not.toMatch(/lda\.gov did not answer/);
    // Rules review I2: no such bill on Congress.gov is "no records found", never "did not answer".
    const noBill = at({ status: "not_counted", reason: "no_bill" }, false);
    expect(noBill).toMatch(/no bill with this number on Congress\.gov/i);
    expect(noBill).not.toMatch(/did not answer/i);
  });

  it("while a first answer counts the forms: a placeholder the bars replace, the height they will take kept (streaming wave)", () => {
    draw(billCard({ nodeId: "bill:s1367-119", result: { status: "none" }, lobbying: { status: "not_counted", reason: "counting" }, today: "2026-12-17" }), false);
    const fig = screen.getByRole("figure");
    expect(fig.textContent).toMatch(/counting the filings that name S\. 1367/i);
    expect(fig.textContent).not.toMatch(/\d+ (forms|filings)\b/);
    expect(fig.querySelector('[data-placeholder="bars"]')?.className).toMatch(/\bh-20\b/);
    expect(within(fig).getByRole("status").textContent).toMatch(/counting/i);
  });

  // The CHIPS run (2026-12-17): lda.gov too busy to answer every page. The bars count what was read, the card says plainly
  // how much was not, and nothing on it reads as the whole count.
  // Fix 4d (2026-12-18): a very large bill is read to a ceiling, newest first, and the card says so plainly.
  it("a list read to the ceiling: 'this bill has about N results; the newest X were read', in both wordings", () => {
    const busy = { read: 2_500, of: 20_588, searches: 3, ceiling: true as const };
    for (const plain of [false, true]) {
      cleanup();
      draw(billCard({ nodeId: "bill:hr3684-117", result: { status: "none" }, lobbying: { status: "ok", rows: ROWS, searched: SEARCHED, busy }, today: "2026-12-17" }), plain);
      const note = within(screen.getByRole("figure")).getByRole("note").textContent ?? "";
      expect(note).toMatch(/This bill has about 20,588 results on lda\.gov; the newest 2,500 were read/);
      expect(note).not.toMatch(/busy/);
      expect(note).toMatch(/full count is not known/i);
    }
  });

  it("lda.gov too busy to finish: bars of what was read, and how much was not, in both wordings", () => {
    const busy = { read: 300, of: 1770, searches: 1, unanswered: 2, unchecked: 5 };
    for (const plain of [false, true]) {
      cleanup();
      draw(billCard({ nodeId: "bill:s1367-119", result: { status: "none" }, lobbying: { status: "ok", rows: ROWS, searched: SEARCHED, busy }, today: "2026-12-17" }), plain);
      const fig = screen.getByRole("figure");
      expect(screen.getByRole("list", { name: /forms per quarter/i })).toBeTruthy();
      const note = within(fig).getByRole("note").textContent ?? "";
      expect(note).toMatch(/one search/i); // read/of are that search's own results, not every search's
      expect(note).toMatch(/300 of (its )?1,770/i);
      expect(note).toMatch(/lda\.gov was busy/i);
      expect(note).toMatch(/2 searches/);
      expect(note).toMatch(/5 /);
      expect(note).toMatch(/full count is not known/i);
      expect(note).not.toMatch(/posted/); // no window is said without one from the records
      expect(fig.textContent).toMatch(/Ask the question again to read the rest\./); // no Try again without a way to read again
      expect(fig.textContent).not.toMatch(/Counted from all/);
    }
  });

  it("lda.gov too busy: the notice says which part was read and the days the forms read were posted (Job C)", () => {
    const busy = { read: 300, of: 1770, searches: 1, numbers: "part" as const, title: "none" as const, posted: { from: "2022-10-20", to: "2024-05-24" } };
    for (const [plain, want] of [[false, /Bill-number searches: read in part; title search: not read\. Newest filings requested first; the filings read were posted 2022-10-20 to 2024-05-24\./], [true, /posted from Oct 20, 2022 to May 24, 2024\./]] as const) {
      cleanup();
      draw(billCard({ nodeId: "bill:hr4346-117", result: { status: "none" }, lobbying: { status: "ok", rows: ROWS, searched: SEARCHED, busy }, today: "2026-12-17" }), plain);
      expect(within(screen.getByRole("figure")).getByRole("note").textContent).toMatch(want);
    }
  });

  // Job D (decision 036): a busy list kept from an earlier read says how long ago it was read, beside its read window, and still
  // never reads as the whole count.
  it("lda.gov too busy, the list kept from an earlier read: says how long ago, beside the read window, never whole", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-17T10:04:30.000Z"));
    try {
      const busy = { read: 300, of: 1770, searches: 1, numbers: "part" as const, posted: { from: "2022-10-20", to: "2024-05-24" }, readAt: "2026-12-17T10:00:00.000Z" };
      for (const [plain, want] of [[false, /posted 2022-10-20 to 2024-05-24\. Read 4 minutes ago and kept for five minutes while lda\.gov is busy; Try again reads it again\./], [true, /May 24, 2024\. The app read this list 4 minutes ago and keeps it for five minutes while lda\.gov is busy; Try again reads it again\./]] as const) {
        cleanup();
        draw(billCard({ nodeId: "bill:hr4346-117", result: { status: "none" }, lobbying: { status: "ok", rows: ROWS, searched: SEARCHED, busy }, today: "2026-12-17" }), plain);
        const note = within(screen.getByRole("figure")).getByRole("note").textContent ?? "";
        expect(note).toMatch(want);
        expect(note).toMatch(/full count is not known/);
      }
      cleanup();
      draw(billCard({ nodeId: "bill:hr4346-117", result: { status: "none" }, lobbying: { status: "ok", rows: ROWS, searched: SEARCHED, busy: { read: 300, of: 1770, readAt: "2026-12-17T10:04:10.000Z" } }, today: "2026-12-17" }), false);
      expect(screen.getByRole("note").textContent).toMatch(/Read less than a minute ago/);
      cleanup();
      draw(billCard({ nodeId: "bill:hr4346-117", result: { status: "none" }, lobbying: { status: "ok", rows: ROWS, searched: SEARCHED, busy: { read: 300, of: 1770 } }, today: "2026-12-17" }), false);
      expect(screen.getByRole("note").textContent).not.toMatch(/ago/); // read just now: no age
    } finally {
      vi.useRealTimers();
    }
  });

  it("the day the record was read is the day in Washington: 23:30 Eastern on Dec 17 reads Dec 17, not the UTC Dec 18 (Job C)", () => {
    const read = { ...NOFAKES, bill: { ...(NOFAKES as { bill: object }).bill, fetchedAt: "2026-12-18T04:30:00.000Z" } } as BillTimelineProps;
    for (const [plain, want] of [[true, "Read from Congress.gov on Dec 17, 2026"], [false, "Congress.gov, read 2026-12-17"]] as const) {
      cleanup();
      draw(read, plain);
      expect(document.body.textContent).toContain(want);
    }
  });

  it("lda.gov too busy: Try again reads the bill again (no model call) and says when that failed", async () => {
    const onRefetchCard = vi.fn(async () => "Could not check. The server did not answer just now. Try again in a moment.");
    const { container } = render(
      <RecordProvider value={{ recordFor: () => null, onRetry: vi.fn(), onRefetchCard }}>
        <WordingProvider value={{ plain: false, bill: true }}>
          <BillTimeline {...billCard({ nodeId: "bill:s1367-119", result: { status: "none" }, lobbying: { status: "ok", rows: ROWS, searched: SEARCHED, busy: { read: 300, of: 1770, searches: 1 } }, today: "2026-12-17" })} />
        </WordingProvider>
      </RecordProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRefetchCard).toHaveBeenCalledWith("bill:s1367-119");
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/^Could not check/);
    await expectNoAxeViolations(container);
  });

  it("a shared link has no Try again", () => {
    render(
      <RecordProvider value={{ recordFor: () => null, onRetry: vi.fn(), canRetry: false, onRefetchCard: vi.fn() }}>
        <BillTimeline {...billCard({ nodeId: "bill:s1367-119", result: { status: "none" }, lobbying: { status: "ok", rows: ROWS, searched: SEARCHED, busy: { read: 300, of: 1770, searches: 1 } }, today: "2026-12-17" })} />
      </RecordProvider>,
    );
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("lda.gov too busy and nothing read names the bill: never 'no records found'", () => {
    draw(billCard({ nodeId: "bill:s1367-119", result: { status: "none" }, lobbying: { status: "ok", rows: [], searched: SEARCHED, busy: { read: 25, of: 508, searches: 1 } }, today: "2026-12-17" }), false);
    const text = screen.getByRole("figure").textContent ?? "";
    expect(text).not.toMatch(/no records found/i);
    expect(text).toMatch(/25 of (its )?508/i);
  });

  it("no filing on record names the bill: says so and draws no bars", () => {
    draw(billCard({ nodeId: "bill:s1367-119", result: { status: "none" }, lobbying: { status: "ok", rows: [], searched: SEARCHED }, today: "2026-12-17" }), false);
    expect(screen.queryByRole("list", { name: /forms per quarter/i })).toBeNull();
    expect(screen.getByRole("figure").textContent).toMatch(/no records found/i);
  });
});
