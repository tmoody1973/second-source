// @vitest-environment jsdom
// The member card: on the bill card the sponsor and every co-sponsor are buttons; one opens that member's card in the side
// panel, with "Back to the bill". Drawn through the OpenUI Renderer from the server's own statements for the real S. 1367
// record and the bundled congress-legislators snapshot, as the workspace draws them. No model and no network.
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Renderer } from "@openuidev/react-lang";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MemberProfile } from "@/components/evidence/MemberProfile";
import { PanelChromeProvider } from "@/components/workspace/panel-chrome";
import { billCard } from "@/lib/bill/card";
import type { RecordRef } from "@/lib/domain";
import { memberProfiles } from "@/lib/member/card";
import type { Roster } from "@/lib/member/roster";
import { rosterEntry } from "@/lib/member/roster";
import { libraryFor } from "@/lib/openui/persons";
import { factRows } from "@/lib/panel/rows";
import { panelFigures } from "@/lib/panel/statements";
import { WordingProvider } from "@/lib/plain/wording-context";
import { RecordProvider, type RecordContextValue } from "@/lib/records/record-context";
import type { SourceRecord } from "@/lib/records/cache";
import { getBill, type CongressBill } from "@/lib/sources/congress";
import type { LdaFiling } from "@/lib/sources/lda";
import { expectNoAxeViolations } from "./helpers";

afterEach(cleanup);

const route = (rec: Record<string, unknown>) => async (u: URL | RequestInfo) => {
  const p = new URL(String(u)).pathname;
  const part = p.endsWith("/actions") ? rec.actions : p.endsWith("/cosponsors") ? rec.cosponsors : p.endsWith("/committees") ? rec.committees : p.endsWith("/summaries") ? rec.summaries : p.endsWith("/titles") ? { titles: [], pagination: { count: 0 } } : rec.bill;
  return new Response(JSON.stringify(part));
};
let BILL: CongressBill;
beforeAll(async () => {
  vi.stubEnv("CONGRESS_API_KEY", "test-key-not-real");
  const r = await getBill({ congress: 119, type: "s", number: 1367 }, { fetchImpl: route(JSON.parse(readFileSync("tests/fixtures/congress/s1367-119.json", "utf8"))) as typeof fetch });
  vi.unstubAllEnvs();
  if (r.status !== "ok") throw new Error("expected ok");
  BILL = r.rows[0] as CongressBill;
});

const filings = JSON.parse(readFileSync("tests/fixtures/lda/radius-400599826.json", "utf8")) as LdaFiling[];
const ROWS = factRows(filings.slice(0, 5).map((f): SourceRecord => ({ ref: `lda:${f.filing_uuid}` as RecordRef, source: "lda", nativeId: f.filing_uuid, url: "https://lda.gov/x", fetchedAt: "2026-12-14T00:00:00.000Z", payload: f })));

function program(roster: Roster = rosterEntry): string {
  const card = billCard({ nodeId: "bill:s1367-119", result: { status: "ok", bill: BILL, fetchedAt: "2026-12-17T10:00:00.000Z" }, lobbying: { status: "not_counted", reason: "late" }, today: "2026-12-17", roster });
  return panelFigures("bill:s1367-119", ROWS, null, undefined, card)!.text;
}

const RECORDS: RecordContextValue = { recordFor: () => null, onRetry: () => {} };
const draw = (p: string, plain = false) =>
  render(
    <RecordProvider value={RECORDS}>
      <WordingProvider value={{ plain, bill: true }}>
        <PanelChromeProvider value={{ dials: <p>Dials go here.</p>, outside: null }}>
          <Renderer response={p} library={libraryFor("reporter")} />
        </PanelChromeProvider>
      </WordingProvider>
    </RecordProvider>,
  );

const billCardRegion = () => screen.getByRole("region", { name: /^Bill card: S\. 1367/, hidden: true });

describe("clickable members on the bill card", () => {
  it("the sponsor is a real button; it opens his card in the panel and hides the bill, no model call", async () => {
    const { container } = draw(program());
    const btn = screen.getByRole("button", { name: /^Sen\. Christopher A\. Coons, open the member card/ });
    expect(btn.tagName).toBe("BUTTON");
    btn.focus();
    fireEvent.click(btn);
    const card = screen.getByRole("region", { name: "Member card: Sen. Christopher A. Coons" });
    expect(within(card).getByRole("heading", { level: 3, name: "Sen. Christopher A. Coons" })).toBeTruthy();
    expect(document.activeElement).toBe(within(card).getByRole("heading", { level: 3 }));
    expect(billCardRegion().closest("[hidden]")).not.toBeNull();
    expect(screen.getByText("Dials go here.").closest("[hidden]")).not.toBeNull(); // hidden with the rest, never unmounted
    expect(within(card).getByText("D-DE · Senate")).toBeTruthy();
    expect(within(card).getByRole("img", { name: "Photo of Sen. Christopher A. Coons" }).getAttribute("src")).toContain("/C001088.jpg");
    await expectNoAxeViolations(container);
  });

  it("says what he did on this bill and which of his committees it was referred to, with the days, from the records", () => {
    draw(program());
    fireEvent.click(screen.getByRole("button", { name: /^Sen\. Christopher A\. Coons, open/ }));
    const card = screen.getByRole("region", { name: /^Member card/ });
    const here = within(card).getByRole("region", { name: "In this search" });
    expect(here.textContent).toContain("Sponsor of S. 1367");
    expect(here.textContent).toContain("Introduced 2025-04-09");
    const ju = within(card).getByText("Senate Committee on the Judiciary").closest("li")!;
    expect(ju.textContent).toContain("S. 1367 was referred to this committee on 2025-04-09.");
    const ap = within(card).getByText("Senate Committee on Appropriations").closest("li")!;
    expect(ap.textContent).not.toContain("referred");
    expect(ap.textContent).toContain("Ranking Member");
    expect(card.textContent).toContain("congress-legislators");
    expect(card.textContent).toContain("2026-12-17");
  });

  it("links the official website and each account, each opening in a new tab", () => {
    draw(program());
    fireEvent.click(screen.getByRole("button", { name: /^Sen\. Christopher A\. Coons, open/ }));
    const card = screen.getByRole("region", { name: /^Member card/ });
    const site = within(card).getByRole("link", { name: /coons\.senate\.gov.*official website/ });
    expect(site.getAttribute("href")).toBe("https://www.coons.senate.gov");
    expect(site.getAttribute("target")).toBe("_blank");
    expect(site.getAttribute("rel")).toBe("noopener noreferrer");
    expect(within(card).getByRole("link", { name: /X @ChrisCoons/ }).getAttribute("href")).toBe("https://x.com/ChrisCoons");
    expect(within(card).getByRole("link", { name: /Bluesky coons\.senate\.gov/ })).toBeTruthy();
  });

  it("a website url that is not http(s) is not drawn as a link (security review minor)", () => {
    const odd: Roster = (id) => {
      const r = rosterEntry(id);
      return r && { ...r, website: "javascript:alert(1)", social: {} };
    };
    draw(program(odd));
    fireEvent.click(screen.getByRole("button", { name: /^Sen\. Christopher A\. Coons, open/ }));
    const card = screen.getByRole("region", { name: /^Member card/ });
    const hrefs = within(card).queryAllByRole("link").map((l) => l.getAttribute("href") ?? "");
    expect(hrefs.some((h) => /^(javascript|data):/.test(h))).toBe(false);
    expect(within(card).getByText("No official website or accounts in the snapshot.")).toBeTruthy();
  });

  it("Back to the bill shows the bill again and puts focus back on the name that was pressed", () => {
    draw(program());
    const btn = screen.getByRole("button", { name: /^Sen\. Christopher A\. Coons, open/ });
    fireEvent.click(btn);
    fireEvent.click(screen.getByRole("button", { name: "Back to the bill" }));
    expect(screen.queryByRole("region", { name: /^Member card/ })).toBeNull();
    expect(billCardRegion().closest("[hidden]")).toBeNull();
    expect(screen.getByText("Dials go here.").closest("[hidden]")).toBeNull();
    expect(document.activeElement).toBe(btn);
  });

  it("each co-sponsor in the list opens their own card, with the day they signed on", () => {
    draw(program());
    fireEvent.click(screen.getByRole("button", { name: /^Show the \d+ co-sponsors/ }));
    const first = BILL.cosponsors[0]!;
    const list = screen.getByRole("list", { name: "Co-sponsors" });
    const buttons = within(list).getAllByRole("button");
    expect(buttons).toHaveLength(BILL.cosponsors.length);
    fireEvent.click(buttons[0]!);
    const card = screen.getByRole("region", { name: /^Member card/ });
    const here = within(card).getByRole("region", { name: "In this search" });
    expect(here.textContent).toContain("Cosponsor of S. 1367");
    expect(here.textContent).toContain(`Signed ${first.sponsorshipDate}`);
  });

  it("Everyone's words: plain party, state and dates", () => {
    draw(program(), true);
    fireEvent.click(screen.getByRole("button", { name: /^Sen\. Christopher A\. Coons, open/ }));
    const card = screen.getByRole("region", { name: /^Member card/ });
    expect(within(card).getByText("Democrat, Delaware · Senate")).toBeTruthy();
    expect(within(card).getByRole("region", { name: "In this search" }).textContent).toContain("Introduced S. 1367 on Apr 9, 2025.");
    expect(within(card).getByText("Senate Committee on the Judiciary").closest("li")!.textContent).toContain("S. 1367 was sent to this committee on Apr 9, 2025.");
  });

  it("a member the snapshot has no entry for: says so, and shows no committees, website or accounts", () => {
    draw(program(() => null));
    fireEvent.click(screen.getByRole("button", { name: /^Sen\. Christopher A\. Coons, open/ }));
    const card = screen.getByRole("region", { name: /^Member card/ });
    expect(card.textContent).toContain("congress-legislators' list of current members has no entry for bioguide id C001088");
    expect(card.textContent).toContain("A former member is not on that list.");
    expect(within(card).queryAllByRole("link")).toHaveLength(0);
    expect(within(card).getByRole("region", { name: "In this search" }).textContent).toContain("Sponsor of S. 1367");
  });

  it("a member card the model writes is never drawn: MemberProfile is not in the prompt", async () => {
    const { promptFor } = await import("@/lib/openui/prompts");
    for (const p of ["everyone", "reporter", "broadcast"] as const) expect(promptFor("panel", p)).not.toContain("MemberProfile");
  });

  it("a member who has changed chambers: the bill's chamber first, then where they sit now (review I6)", () => {
    const x = JSON.parse(readFileSync("tests/fixtures/congress/hr7676-118.json", "utf8")).bill.bill;
    const b = { congress: 118, type: "HR", number: "7676", title: x.title, introducedDate: x.introducedDate, sponsors: x.sponsors, cosponsors: [], committees: [], actions: [], latestAction: null } as unknown as CongressBill;
    const m = memberProfiles(b, rosterEntry)[0]!;
    for (const plain of [true, false]) {
      render(<WordingProvider value={{ plain, bill: true }}><MemberProfile {...m} /></WordingProvider>);
      const card = screen.getByRole("region", { name: /^Member card/ });
      expect(card.textContent).toContain(plain ? "Democrat, California's 28th district · House · now in the Senate" : "D-CA-28 · House · now Senate");
      cleanup();
    }
  });
});
