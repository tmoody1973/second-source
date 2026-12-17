// @vitest-environment jsdom
// "What is Coons saying about this bill?" on the member card, drawn from replies shaped as the server sends them. Only a press
// calls the server; results are web results, dated and linked, apart from the filed records, with the Monid footer.
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MemberSaid } from "@/components/web/MemberSaid";
import type { MemberProfileProps } from "@/lib/openui/member-schema";
import { WordingProvider } from "@/lib/plain/wording-context";
import type { SaidReply } from "@/lib/web/member";
import { expectNoAxeViolations, renderTesting, stubTools } from "../testing/helpers";

afterEach(cleanup);
const SITE = JSON.parse(readFileSync("tests/fixtures/web/monid-exa-coons-site.json", "utf8")).body.output.results as { title: string; url: string; publishedDate: string }[];
const M: MemberProfileProps = { bioguideId: "C001088", name: "Sen. Christopher A. Coons", lastName: "Coons", party: "D", state: "DE", chamber: "Senate", role: { kind: "sponsor", date: "2025-04-09" }, bill: { label: "S. 1367", congress: 119, node: "bill:s1367-119" } };
const hits = SITE.slice(0, 2).map((r) => ({ title: r.title, url: r.url, domain: "coons.senate.gov", date: r.publishedDate.slice(0, 10) }));
const reply = (over: Partial<SaidReply> = {}): SaidReply => ({
  member: M.name,
  bill: "S. 1367",
  since: "2025-04-09",
  posts: { status: "none", handle: "ChrisCoons", items: [], read: { count: 53, from: "2026-12-02", to: "2026-12-17", partial: true }, ran: { tool: "Crawl4AI", viaMonid: true, ms: 9800, costUsd: 0.00031, ok: true } },
  site: { status: "ok", domain: "coons.senate.gov", hits, ran: { tool: "Exa", viaMonid: true, ms: 1200, costUsd: 0.004, ok: true } },
  news: { status: "none", hits: [], ran: { tool: "Exa", viaMonid: true, ms: 1100, costUsd: 0.004, ok: true } },
  savedAt: null,
  ...over,
});
const press = () => fireEvent.click(screen.getByRole("button", { name: "What is Coons saying about this bill?" }));

describe("MemberSaid", () => {
  it("shows no control when the server cannot run it", () => {
    renderTesting(<MemberSaid m={M} />, {});
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("calls the server only when pressed, with the bill box and the bioguide id", async () => {
    const { tools, calls } = stubTools({ member_said: () => reply() });
    renderTesting(<MemberSaid m={M} />, tools);
    expect(calls).not.toHaveBeenCalled();
    press();
    await screen.findByRole("region", { name: "Web results: what Sen. Christopher A. Coons is saying" });
    expect(calls).toHaveBeenCalledTimes(1);
    expect(calls).toHaveBeenCalledWith("member_said", { nodeId: "bill:s1367-119", bioguideId: "C001088" });
  });

  it("groups the web results, each dated and linked, says what was read, and carries the Monid footer", async () => {
    const { tools } = stubTools({ member_said: () => reply() });
    const { container } = renderTesting(<MemberSaid m={M} />, tools);
    press();
    const box = await screen.findByRole("region", { name: /^Web results/ });
    expect(box.className).toContain("border-dashed");
    const x = within(box).getByRole("region", { name: "Their posts on X (@ChrisCoons)" });
    expect(x.textContent).toContain("No posts naming S. 1367 or its short title among the 53 posts read, 2026-12-02 to 2026-12-17.");
    expect(x.textContent).toContain("newest few hundred posts");
    expect(x.textContent).toContain("Searched with Crawl4AI via Monid · 9.8 s · $0.0003");
    const site = within(box).getByRole("region", { name: "Their official website (coons.senate.gov)" });
    const links = within(site).getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]!.getAttribute("href")).toBe(hits[0]!.url);
    expect(links[0]!.getAttribute("target")).toBe("_blank");
    expect(site.textContent).toContain(`${hits[0]!.date} · Web result`);
    expect(site.textContent).toContain("Searched with Exa via Monid");
    const news = within(box).getByRole("region", { name: "News" });
    expect(news.textContent).toContain("No news results found since 2025-04-09.");
    await expectNoAxeViolations(container);
  });

  it("a post is shown as written, with its date and a link to it", async () => {
    const items = [{ text: "Recorded-shape test post naming the NO FAKES Act.", url: "https://x.com/ChrisCoons/status/1", date: "2025-05-01" }];
    const { tools } = stubTools({ member_said: () => reply({ posts: { ...reply().posts, status: "ok", items } }) });
    renderTesting(<MemberSaid m={M} />, tools);
    press();
    const x = await screen.findByRole("region", { name: "Their posts on X (@ChrisCoons)" });
    expect(within(x).getByText("Recorded-shape test post naming the NO FAKES Act.")).toBeTruthy();
    expect(within(x).getByRole("link", { name: /Open the post on X/ }).getAttribute("href")).toBe("https://x.com/ChrisCoons/status/1");
    expect(x.textContent).toContain("2025-05-01 · Web result");
  });

  it("no account on record, and a group that could not be checked, say so; Try again asks again", async () => {
    let n = 0;
    const { tools, calls } = stubTools({
      member_said: () => (n++ === 0 ? reply({ posts: { status: "no_account", handle: null, items: [], read: null, ran: null }, news: { status: "could_not_check", hits: [], ran: null } }) : reply()),
    });
    renderTesting(<MemberSaid m={M} />, tools);
    press();
    const box = await screen.findByRole("region", { name: /^Web results/ });
    expect(within(box).getByRole("region", { name: "Their posts on X" }).textContent).toContain("No X account is on record in congress-legislators, so posts were not searched.");
    expect(within(box).getByRole("region", { name: "News" }).textContent).toContain("Could not check: the news search did not answer.");
    fireEvent.click(within(box).getByRole("button", { name: "Try again" }));
    await screen.findByRole("region", { name: "Their posts on X (@ChrisCoons)" });
    expect(calls).toHaveBeenCalledTimes(2);
  });

  it("Everyone's words: plain dates", async () => {
    const { tools } = stubTools({ member_said: () => reply() });
    renderTesting(<WordingProvider value={{ plain: true, bill: true }}><MemberSaid m={M} /></WordingProvider>, tools);
    press();
    const x = await screen.findByRole("region", { name: "Their posts on X (@ChrisCoons)" });
    expect(x.textContent).toContain("None of the 53 posts read, from Dec 2, 2026 to Dec 17, 2026, name S. 1367 or its short title.");
  });

  it("a refused call says why, with Try again", async () => {
    const { tools } = stubTools({ member_said: () => { throw new Error("You've used today's free answers. They reset at midnight Eastern."); } });
    renderTesting(<MemberSaid m={M} />, tools);
    press();
    expect((await screen.findByText(/today's free answers/)).textContent).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
