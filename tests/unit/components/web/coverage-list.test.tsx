// @vitest-environment jsdom
// "Has this been reported?" and "Check against the filings" (Task 26), drawn from replies shaped as the server sends them.
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LargeFrame } from "@/components/evidence/size";
import { ArticleCheck } from "@/components/web/ArticleCheck";
import { CoverageList } from "@/components/web/CoverageList";
import type { CheckReply, CoverageReply } from "@/lib/web/tools";
import { expectNoAxeViolations, LDA_REF, LDA_REF_2, renderTesting, stubTools } from "../testing/helpers";

afterEach(cleanup);
const NODE = "client:66450";
const SEARCH = JSON.parse(readFileSync("tests/fixtures/web/monid-exa-search.json", "utf8")).body.output.results as { title: string; url: string; publishedDate?: string }[];

const coverage = (over: Partial<CoverageReply> = {}): CoverageReply => ({
  status: "ok",
  subject: "ANTHROPIC, PBC",
  query: "News article reporting on lobbying by ANTHROPIC, PBC",
  results: SEARCH.slice(0, 2).map((r, i) => ({ title: r.title, url: r.url, domain: new URL(r.url).hostname.replace(/^www\./, ""), date: i === 0 ? "2026-07-21" : null, id: `id-${i}` })),
  ran: { tool: "Exa", viaMonid: true, ms: 7729, costUsd: 0.004, ok: true },
  savedAt: null,
  ...over,
});
const LDA = [LDA_REF, LDA_REF_2];
const check = (over: Partial<CheckReply> = {}): CheckReply => ({
  status: "ok",
  domain: "axios.com",
  rows: [
    { kind: "figure", article: "…show it paid $740,000 to Continental Strategy…", filings: "$740,000: a sum computed here of 6 reports, Q2 2025 to Q3 2026.", refs: LDA, state: "matches" },
    { kind: "figure", article: "…paid two firms $1.63 million…", filings: "No report held here, and no sum of them, shows $1,630,000.", refs: [], state: "not_in_records" },
    { kind: "person", article: "…lobbyist Alberto Martinez, Rubio's…", filings: "ALBERTO MARTINEZ is listed as a lobbyist on 7 of these filings.", refs: LDA, state: "in_filing" },
    { kind: "figure", article: "…Google spent $90,000 last quarter…", filings: "Reports held here show $90,000, but this part of the article does not name ANTHROPIC or CONTINENTAL STRATEGY, so it is not counted as a match.", refs: [], state: "unlinked" },
  ],
  checked: { subject: "ANTHROPIC, PBC", filings: 7, reports: 6 },
  ran: [{ tool: "TinyFish", viaMonid: true, ms: 9115, costUsd: 0, ok: true }],
  ms: 9300,
  ...over,
});
const open = () => fireEvent.click(screen.getByRole("button", { name: "Has this been reported?" }));

describe("CoverageList", () => {
  it("broadcast's large panel is read on air: no search and no Check against the filings, even with the tools (Task 28)", () => {
    const { tools } = stubTools({ web_coverage: () => coverage(), check_article: () => check() });
    renderTesting(<LargeFrame><CoverageList nodeId={NODE} /><ArticleCheck box={{ nodeId: NODE }} resultId="id-0" title="t" /></LargeFrame>, tools);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows no control when the server cannot search", () => {
    renderTesting(<CoverageList nodeId={NODE} />, {});
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("one click, one search; results are labelled web results with the outlet, date and a safe link", async () => {
    const { tools, calls } = stubTools({ web_coverage: () => coverage() });
    renderTesting(<CoverageList nodeId={NODE} />, tools);
    open();
    expect(await screen.findByText("Web results")).toBeTruthy();
    expect(calls).toHaveBeenCalledTimes(1);
    expect(calls).toHaveBeenCalledWith("web_coverage", { nodeId: NODE });
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText("axios.com")).toBeTruthy();
    expect(within(items[0]!).getByText(/2026-07-21/)).toBeTruthy();
    expect(within(items[1]!).getByText(/no date/)).toBeTruthy();
    const link = within(items[0]!).getByRole("link");
    expect(link.getAttribute("href")).toBe(SEARCH[0]!.url);
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByText("Searched with Exa via Monid · 7.7 s · $0.004")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Has this been reported?" })).toBeNull();
  });

  it("a saved search shows the day and time it ran, and says no new call was made (Task 28)", async () => {
    const { tools } = stubTools({ web_coverage: () => coverage({ savedAt: "2026-12-17T21:04:00.000Z" }) });
    renderTesting(<CoverageList nodeId={NODE} />, tools);
    open();
    expect(await screen.findByText("Searched with Exa via Monid · 7.7 s · $0.004 · searched Dec 17, 2026 at 4:04 p.m. Eastern, a saved search, no new call")).toBeTruthy();
  });

  it("a saved article check shows when it was read; a new one shows no capture line (Task 28)", async () => {
    const { tools } = stubTools({ web_coverage: () => coverage(), check_article: (a) => check(a.resultId === "id-0" ? { savedAt: "2026-12-17T21:05:00.000Z" } : {}) });
    renderTesting(<CoverageList nodeId={NODE} />, tools);
    open();
    await screen.findByText("Web results");
    const [first, second] = screen.getAllByRole("button", { name: /Check against the filings/ });
    fireEvent.click(first!);
    expect(await screen.findByText("Read Dec 17, 2026 at 4:05 p.m. Eastern. This is that saved reading, not a new one.")).toBeTruthy();
    fireEvent.click(second!);
    await screen.findAllByText("The article says");
    expect(screen.getAllByText(/This is that saved reading/)).toHaveLength(1);
  });

  it("without Monid the footer does not say via Monid, and gives no price it was not told", async () => {
    const { tools } = stubTools({ web_coverage: () => coverage({ ran: { tool: "Exa", viaMonid: false, ms: 2100, costUsd: null, ok: true } }) });
    renderTesting(<CoverageList nodeId={NODE} />, tools);
    open();
    expect(await screen.findByText("Searched with Exa · 2.1 s")).toBeTruthy();
    expect(screen.getAllByRole("listitem")[0]!.textContent).toContain("2026-07-21 · Web result");
    expect(document.body.textContent).not.toContain("via Monid");
  });

  it("each result carries a small via Monid label when Monid served it, in 12px text (Task 28)", async () => {
    const { tools } = stubTools({ web_coverage: () => coverage() });
    renderTesting(<CoverageList nodeId={NODE} />, tools);
    open();
    await screen.findByText("Web results");
    const label = within(screen.getAllByRole("listitem")[0]!).getByText("2026-07-21 · Web result · via Monid");
    expect(label.className).toContain("text-xs");
  });

  it("zero results say so and name what was searched; a failure says Could not check, not zero", async () => {
    const none = stubTools({ web_coverage: () => coverage({ status: "none", results: [] }) });
    renderTesting(<CoverageList nodeId={NODE} />, none.tools);
    open();
    expect(await screen.findByText("No news results found")).toBeTruthy();
    expect(screen.getByText(/News article reporting on lobbying by ANTHROPIC, PBC/)).toBeTruthy();
    cleanup();
    const failed = stubTools({ web_coverage: () => coverage({ status: "could_not_check", results: [] }) });
    renderTesting(<CoverageList nodeId={NODE} />, failed.tools);
    open();
    expect(await screen.findByText("Could not check")).toBeTruthy();
    expect(screen.queryByText("No news results found")).toBeNull();
    expect(screen.getByText("Nothing is known yet: this is not the same as no news.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("a thrown error (limit reached) is shown, and is not zero results", async () => {
    const { tools } = stubTools({ web_coverage: () => { throw new Error("You've used today's free answers."); } });
    renderTesting(<CoverageList nodeId={NODE} />, tools);
    open();
    expect(await screen.findByText("Could not check")).toBeTruthy();
    expect(screen.getByText("You've used today's free answers.")).toBeTruthy();
    expect(screen.getByText("Nothing is known yet: this is not the same as no news.")).toBeTruthy();
  });

  it("each result can be checked against the filings only when the server can read articles", async () => {
    const { tools } = stubTools({ web_coverage: () => coverage() });
    renderTesting(<CoverageList nodeId={NODE} />, tools);
    open();
    await screen.findByText("Web results");
    expect(screen.queryByRole("button", { name: /Check against the filings/ })).toBeNull();
  });

  it("checking a story sends back the result id only, and draws the comparison with its sources", async () => {
    const { tools, calls } = stubTools({ web_coverage: () => coverage(), check_article: () => check() });
    renderTesting(<CoverageList nodeId={NODE} />, tools);
    open();
    await screen.findByText("Web results");
    fireEvent.click(screen.getAllByRole("button", { name: /Check against the filings/ })[0]!);
    expect(await screen.findByText("The article says")).toBeTruthy();
    expect(calls).toHaveBeenLastCalledWith("check_article", { nodeId: NODE, resultId: "id-0" });
    expect(screen.getByText("Matches")).toBeTruthy();
    expect(screen.getByText("In filing")).toBeTruthy();
    expect(screen.getByText("Not in these records")).toBeTruthy();
    expect(screen.getByText("Not tied to this subject")).toBeTruthy();
    expect(screen.getByText(/Compared with the 7 filings held here for ANTHROPIC, PBC/)).toBeTruthy();
    expect(screen.getByText("Read with TinyFish via Monid · 9.3 s · $0 · compared in code, no model")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /opens the filing/ }).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/\b(false|wrong|verified|confirmed)\b/i);
  });

  it("an article that cannot be read says so; nothing comparable says so", async () => {
    const { tools } = stubTools({
      web_coverage: () => coverage(),
      check_article: (a) =>
        a.resultId === "id-0"
          ? check({ status: "unreadable", rows: [], checked: null, ran: [{ tool: "TinyFish", viaMonid: true, ms: 14729, costUsd: 0, ok: false }, { tool: "Firecrawl", viaMonid: true, ms: 3000, costUsd: null, ok: false }] })
          : check({ rows: [] }),
    });
    renderTesting(<CoverageList nodeId={NODE} />, tools);
    open();
    await screen.findByText("Web results");
    const [first, second] = screen.getAllByRole("button", { name: /Check against the filings/ });
    fireEvent.click(first!);
    expect(await screen.findByText("Could not open this article")).toBeTruthy();
    expect(screen.getByText(/TinyFish via Monid \(could not read it\), then Firecrawl via Monid \(could not read it\)/)).toBeTruthy();
    fireEvent.click(second!);
    expect(await screen.findByText(/Nothing in this article could be compared/)).toBeTruthy();
  });

  it("has no axe violations with results and a comparison open", async () => {
    const { tools } = stubTools({ web_coverage: () => coverage(), check_article: () => check() });
    const { container } = renderTesting(<CoverageList leadId="0200656a-c22b-464c-a506-6fe1932e4dde" />, tools);
    open();
    await screen.findByText("Web results");
    fireEvent.click(screen.getAllByRole("button", { name: /Check against the filings/ })[0]!);
    await screen.findByText("The article says");
    await expectNoAxeViolations(container);
  });
});
