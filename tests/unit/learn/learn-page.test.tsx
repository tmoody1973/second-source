// @vitest-environment jsdom
// Task 32c: /learn with "Type any topic". Real bills come back under "Did you mean one of these?"; nothing is taught until one
// is picked; the picked bill's story then replaces the saved one, from step 1. Honest states for no bills and a failed source.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LearnPage } from "@/components/learn/LearnPage";
import type { TopicAnswer } from "@/lib/learn/handler";
import { noFakesStory } from "@/lib/learn/story";
import { walkStory } from "@/lib/learn/walk";
import { expectNoAxeViolations } from "../components/evidence/helpers";
import { base } from "./walk-fixtures";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const story = noFakesStory();
const OK: TopicAnswer = {
  status: "ok", words: ["insulin"], congress: 119, unread: 1,
  bills: [{ id: "hr10227-119", label: "H.R. 10227", title: "Improving Needed Safeguards for Users of Lifesaving Insulin Now Act of 2026", latest: "December 1, 2026: Referred to the House Committee on Energy and Commerce.", sponsor: null, url: "https://www.congress.gov/bill/119th-congress/house-bill/10227", matched: "title", congress: 119, law: null }],
};
const PICKED = walkStory(base({ bill: { type: "hr", number: "10227", congress: 119, title: "Improving Needed Safeguards for Users of Lifesaving Insulin Now Act of 2026", url: OK.status === "ok" ? OK.bills[0]!.url : "", summary: null, latest: null, actions: null, read: "2026-12-17" } }));
/** The words a sighted person sees: the text without the screen-reader-only part. */
const seen = (el: Element): string => {
  const c = el.cloneNode(true) as Element;
  c.querySelectorAll(".sr-only").forEach((n) => n.remove());
  return c.textContent ?? "";
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const h2 = () => screen.getAllByRole("heading", { level: 2 }).find((h) => h.closest("main"))!;
const typeTopic = (t: string) => {
  fireEvent.change(screen.getByRole("searchbox", { name: "Or type any topic" }), { target: { value: t } });
  fireEvent.click(screen.getByRole("button", { name: "Find bills" }));
};

describe("Type any topic", () => {
  it("lists real bills to pick from, teaches nothing until one is picked, then walks through that bill", async () => {
    const calls: { url: string; body: unknown }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return url === "/api/learn/topic" ? reply(OK) : reply({ story: PICKED });
    }));
    const { container } = render(<LearnPage initial={story} initialLabel="S. 1367" />);
    typeTopic("insulin");
    const list = await screen.findByRole("list", { name: "Did you mean one of these?" });
    const item = within(list).getByRole("listitem");
    expect(within(item).getByRole("heading", { level: 3 }).textContent).toBe("Improving Needed Safeguards for Users of Lifesaving Insulin Now Act of 2026");
    expect(item.textContent).toContain("H.R. 10227 · 119th Congress · found in its title");
    expect(item.textContent).toContain("Latest action, December 1, 2026: Referred to the House Committee on Energy and Commerce.");
    expect(within(item).getByRole("link", { name: "Read H.R. 10227 (119th) on Congress.gov" }).getAttribute("href")).toBe("https://www.congress.gov/bill/119th-congress/house-bill/10227");
    expect(screen.getByText(/Congress\.gov did not answer for 1 more/)).toBeTruthy();
    // "Show on the map" (spec 2026-12-19): one per card, a real link that opens the workspace and draws the bill's map
    // WCAG 2.5.3: the visible words open the accessible name, whole; the bill follows for screen readers
    const show = within(item).getAllByRole("link", { name: /^Show on the map, / });
    expect(show).toHaveLength(1);
    expect(seen(show[0]!)).toBe("Show on the map");
    expect(show[0]!.getAttribute("aria-label")).toBe("Show on the map, H.R. 10227"); // not a hidden span: Chrome adds " ," there
    expect(within(item).getByRole("link", { name: "Show on the map, H.R. 10227" }).getAttribute("href")).toBe("/?bill=hr10227-119");
    expect(show[0]!.getAttribute("rel")).toBe("nofollow"); // a crawler running the page's script never starts a run
    // Task 30b (h): while bills are listed the old story's steps are not drawn under them; nothing is taught until a pick
    expect(screen.queryByRole("main")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Steps" })).toBeNull();
    await expectNoAxeViolations(container);
    fireEvent.click(within(item).getByRole("button", { name: "Walk through H.R. 10227" }));
    await waitFor(() => expect(h2().textContent).toBe("H.R. 10227: Improving Needed Safeguards for Users of Lifesaving Insulin Now Act of 2026"));
    expect(screen.getByText("Step 1 of 5")).toBeTruthy();
    expect(screen.getByText("How lobbying works, on H.R. 10227")).toBeTruthy();
    expect(calls).toEqual([{ url: "/api/learn/topic", body: { topic: "insulin" } }, { url: "/api/learn/bill", body: { bill: "hr10227-119" } }]);
  });

  it("bills found by their loaded titles name their own Congress and law, and the pick asks for that bill (the CHIPS question)", async () => {
    const across: TopicAnswer = {
      status: "ok", words: ["chips"], congress: null, unread: 0,
      bills: [{ id: "hr4346-117", label: "H.R. 4346", title: "Chips and Science Act", latest: "August 9, 2022: Became Public Law No: 117-167.", sponsor: "Rep. Ryan, Tim [D-OH-13]", url: "https://www.congress.gov/bill/117th-congress/house-bill/4346", matched: "title", congress: 117, law: "Public Law 117-167" }],
    };
    const calls: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return url === "/api/learn/topic" ? reply(across) : reply({ error: "stop here" }, 500);
    }));
    render(<LearnPage initial={story} initialLabel="S. 1367" />);
    typeTopic("chips act");
    const item = within(await screen.findByRole("list", { name: "Did you mean one of these?" })).getByRole("listitem");
    expect(item.textContent).toContain("H.R. 4346 · 117th Congress · found in its title");
    expect(item.textContent).toContain("Became law: Public Law 117-167");
    const subtitle = screen.getByText(/^Bills from the 117th Congress onward whose titles hold these words: chips\./);
    expect(subtitle.textContent).toContain("Bills from the 117th Congress onward whose titles hold these words: chips.");
    expect(subtitle.textContent).not.toContain("Congress on whose");
    expect(within(item).getByRole("link", { name: "Show on the map, H.R. 4346, 117th Congress" }).getAttribute("href")).toBe("/?bill=hr4346-117");
    fireEvent.click(within(item).getByRole("button", { name: "Walk through H.R. 4346, 117th Congress" }));
    await waitFor(() => expect(calls).toContainEqual({ url: "/api/learn/bill", body: { bill: "hr4346-117" } }));
  });

  it("says no bills found, could not check, or the server's own message, and keeps the saved story", async () => {
    const answers = [reply({ status: "none", words: ["zzqx"], congress: 119, titlesFrom: 117 }), reply({ status: "could_not_check", source: "govinfo" }), reply({ error: "You've used today's free answers. They reset at midnight Eastern." }, 429)];
    vi.stubGlobal("fetch", vi.fn(async () => answers.shift()!));
    render(<LearnPage initial={story} initialLabel="S. 1367" />);
    typeTopic("zzqx");
    expect(await screen.findByText("No bills found. No bill title from the 117th to the 119th Congress holds them, and no bill in the 119th Congress has all of these words in its title or text: zzqx.")).toBeTruthy();
    typeTopic("insulin");
    expect(await screen.findByText(/^Could not check\. GovInfo's bill search did not answer just now/)).toBeTruthy();
    typeTopic("insulin");
    expect((await screen.findByRole("alert")).textContent).toBe("You've used today's free answers. They reset at midnight Eastern.");
    await waitFor(() => expect(h2().textContent).toBe("S. 1367: the NO FAKES Act of 2025")); // no bills listed: the story is back
  });

  // Decision 052: the topic search also searches bill titles by meaning; what it found by meaning, and a meaning search that did
  // not answer, are both said plainly.
  it("a bill found by meaning is labelled so; a meaning search that did not answer is said, never read as none", async () => {
    const byMeaning: TopicAnswer = {
      status: "ok", words: ["tiktok", "ban"], congress: null, unread: 0, meaning: "checked",
      bills: [{ id: "hr7521-118", label: "H.R. 7521", title: "Protecting Americans from Foreign Adversary Controlled Applications Act", latest: null, sponsor: null, url: "https://www.congress.gov/bill/118th-congress/house-bill/7521", matched: "meaning", congress: 118, law: null }],
    };
    const answers = [reply(byMeaning), reply({ status: "none", words: ["zzqx"], congress: 119, titlesFrom: 117, meaning: "unavailable" }), reply({ status: "none", words: ["zzqx"], congress: 119, titlesFrom: 117, meaning: "checked" })];
    vi.stubGlobal("fetch", vi.fn(async () => answers.shift()!));
    render(<LearnPage initial={story} initialLabel="S. 1367" />);
    typeTopic("TikTok ban");
    expect(await screen.findByText(/found by meaning: its titles are close to these, not matched word for word/)).toBeTruthy();
    expect(screen.getByText(/^Bills from the 117th Congress onward whose titles hold these words or are close to them in meaning: tiktok and ban\./)).toBeTruthy();
    typeTopic("zzqx");
    expect(await screen.findByText(/The search by meaning did not answer just now, so only the words in bill titles were checked/)).toBeTruthy();
    expect(screen.queryByText(/close to them in meaning/)).toBeNull();
    typeTopic("zzqx");
    expect(await screen.findByText(/no bill's titles are close to them in meaning/)).toBeTruthy();
  });

  it("Back to the walkthrough puts the story on screen back, as it was (Task 30b, h)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(OK)));
    render(<LearnPage initial={story} initialLabel="S. 1367" />);
    typeTopic("insulin");
    await screen.findByRole("list", { name: "Did you mean one of these?" });
    fireEvent.click(screen.getByRole("button", { name: "Back to the walkthrough of S. 1367" }));
    expect(screen.queryByRole("list", { name: "Did you mean one of these?" })).toBeNull();
    expect(h2().textContent).toBe("S. 1367: the NO FAKES Act of 2025");
  });

  it("searches a topic typed on the home screen once, on arrival", async () => {
    window.history.replaceState(null, "", "/learn?topic=insulin");
    const fetchMock = vi.fn(async () => reply(OK));
    vi.stubGlobal("fetch", fetchMock);
    render(<LearnPage initial={story} initialLabel="S. 1367" />);
    await screen.findByRole("list", { name: "Did you mean one of these?" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((screen.getByRole("searchbox", { name: "Or type any topic" }) as HTMLInputElement).value).toBe("insulin");
  });

  it("after a pick, the topic box stays as it was: no second search, and it can search again", async () => {
    window.history.replaceState(null, "", "/learn?topic=insulin");
    const fetchMock = vi.fn(async (url: string) => (url === "/api/learn/topic" ? reply(OK) : reply({ story: PICKED })));
    vi.stubGlobal("fetch", fetchMock);
    render(<LearnPage initial={story} initialLabel="S. 1367" />);
    fireEvent.click(await screen.findByRole("button", { name: "Walk through H.R. 10227" }));
    await waitFor(() => expect(screen.getByText("How lobbying works, on H.R. 10227")).toBeTruthy());
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/^Looking for bills/)).toBeNull();
    expect((screen.getByRole("button", { name: "Find bills" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText("Step 1 of 5")).toBeTruthy();
  });
});
