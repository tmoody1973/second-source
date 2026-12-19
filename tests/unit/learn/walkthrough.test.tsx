// @vitest-environment jsdom
// Task 32a: the five "New to this?" screens, clicked through as a person would, from the saved S. 1367 story.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Walkthrough } from "@/components/learn/Walkthrough";
import { noFakesStory } from "@/lib/learn/story";
import type { LearnStory } from "@/lib/learn/types";
import { expectNoAxeViolations } from "../components/evidence/helpers";

afterEach(cleanup);
const story = noFakesStory();
const PRINT = /^https:\/\/lda\.gov\/filings\/public\/filing\/[0-9a-f-]{36}\/print\/$/;
const heading = () => screen.getByRole("heading", { level: 2 });
const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));
const map = () => screen.getByRole("figure", { name: /^Map/ });
const boxes = () => [...map().querySelectorAll("[data-box]")].map((b) => b.getAttribute("data-box"));

function toStep(n: number) {
  render(<Walkthrough story={story} />);
  if (n > 1) fireEvent.click(screen.getByRole("button", { name: "About 20" }));
  for (let i = 2; i < n; i++) next();
}

describe("1 GUESS", () => {
  it("names the bill from its record, says which of the four NO FAKES bills it is, and asks for a guess with three buttons", () => {
    toStep(1);
    expect(heading().textContent).toBe("S. 1367: the NO FAKES Act of 2025");
    expect(document.body.textContent).toContain(story.bill!.gloss);
    expect(document.body.textContent).toContain(story.bill!.summary);
    expect(document.body.textContent).toContain(story.bill!.line);
    expect(document.body.textContent).toContain("H.R. 2794, S. 4591 and H.R. 8915");
    expect(screen.getByText("How many companies and groups lobbied on it?")).toBeTruthy();
    for (const g of ["About 5", "About 20", "About 60"]) expect(screen.getByRole("button", { name: g })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull(); // a guess moves on
    expect(boxes()).toEqual(["bill"]);
  });
});

describe("2 WHO", () => {
  it("sets the guess against the count, names known organizations with links to their forms, and defines lobbying", () => {
    toStep(2);
    expect(document.body.textContent).toContain("You guessed about 20. The forms name 58.");
    expect(document.body.textContent).toContain(story.count.how);
    for (const f of story.featured) expect(screen.getByRole("link", { name: f.name }).getAttribute("href")).toMatch(PRINT);
    expect(document.body.textContent).toContain("Lobbying is talking to members of Congress");
    expect(boxes()).toEqual(["bill", "client", "client", "client", "client", "client"]);
    expect(within(map()).getByText("+ 53 more names")).toBeTruthy();
  });
});

describe("3 HOW", () => {
  it("draws the bill, the organization and the firm it hired, and an in-house filer for contrast", () => {
    toStep(3);
    expect(heading().textContent).toMatch(/hire a lobbying firm/i);
    expect(document.body.textContent).toContain("ASCAP hired a lobbying firm, THORN RUN PARTNERS.");
    expect(screen.getByRole("link", { name: story.inHouse!.name }).getAttribute("href")).toBe(story.inHouse!.url);
    expect(boxes()).toContain("firm");
  });
});

describe("4 HOW MUCH", () => {
  it("says what the firm reported, that it covers the whole form, and links the form", () => {
    toStep(4);
    expect(screen.getByText(story.thread!.sentence)).toBeTruthy();
    expect(screen.getByText(story.thread!.caveat)).toBeTruthy();
    expect(screen.getByText(`“${story.thread!.activity}”`)).toBeTruthy();
    expect(screen.getByRole("link", { name: /See the government form/ }).getAttribute("href")).toBe(story.thread!.url);
    expect(within(map()).getByText(story.thread!.box!)).toBeTruthy();
  });
});

describe("5 WHAT WE DON'T KNOW", () => {
  it("lists the three things the forms do not say, and goes into the normal search", () => {
    toStep(5);
    for (const h of ["Which side", "What was said", "Whether it made a difference"]) expect(screen.getByRole("heading", { level: 3, name: h })).toBeTruthy();
    expect(document.body.textContent).toContain(story.unknowns.contacted);
    expect(document.body.textContent).toContain(story.bill!.latestAction);
    const go = screen.getByRole("link", { name: "Search the records yourself" });
    // Names the bill unambiguously (the owner's S. 1367 bug): its short title and its number, which the server reads as the current Congress.
    expect(go.getAttribute("href")).toBe(`/?q=${encodeURIComponent("Who lobbied on the NO FAKES Act (S. 1367)?")}`);
    // "Show on the map" (spec 2026-12-19): beside it, the bill's map drawn from its filings
    // WCAG 2.5.3: the visible words open the accessible name, whole; the bill follows for screen readers
    const show = screen.getByRole("link", { name: "Show on the map, S. 1367" });
    const seen = show.cloneNode(true) as Element;
    seen.querySelectorAll(".sr-only").forEach((n) => n.remove());
    expect(seen.textContent).toBe("Show on the map");
    expect(show.getAttribute("aria-label")).toBe("Show on the map, S. 1367"); // not a hidden span: Chrome adds " ," there
    expect(show.getAttribute("rel")).toBe("nofollow"); // a crawler running the page's script never starts a run
    expect(show.getAttribute("href")).toBe("/?bill=s1367-119");
    fireEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(heading().textContent).toBe("S. 1367: the NO FAKES Act of 2025");
  });

  it("offers Show on the map only when the story names one bill by its id", () => {
    const last = (s: LearnStory) => {
      render(<Walkthrough story={s} />);
      fireEvent.click(screen.getAllByRole("button", { name: /^About / })[0]!);
      for (let i = 2; i < 5; i++) next();
    };
    last({ ...story, search: { href: story.search!.href, label: story.search!.label } }); // a story with no bill id
    expect(screen.getByRole("link", { name: "Search the records yourself" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /^Show on the map/ })).toBeNull();
    cleanup();
    last({ ...story, search: null }); // a story built from a map's own forms
    expect(screen.queryByRole("link", { name: /^Show on the map/ })).toBeNull();
  });
});

describe("the map and the controls", () => {
  it("every solid line on the little map opens its own filing", () => {
    toStep(4);
    const lines = within(map()).getAllByRole("link");
    expect(lines.length).toBeGreaterThan(5);
    for (const l of lines) {
      expect(l.getAttribute("href")).toMatch(PRINT);
      expect(l.getAttribute("aria-label")).toMatch(/^From .+ to .+\. Opens the form\.$/);
    }
  });

  it("the arrow keys move between screens; Back keeps the guess; focus goes to the new screen's heading", () => {
    toStep(2);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(heading().textContent).toMatch(/hire a lobbying firm/i);
    expect(document.activeElement).toBe(heading());
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(document.body.textContent).toContain("You guessed about 20.");
    expect(screen.getByText("Step 2 of 5").getAttribute("aria-live")).toBe("polite");
  });

  it("the right arrow does not skip the guess", () => {
    toStep(1);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(heading().textContent).toBe("S. 1367: the NO FAKES Act of 2025");
  });

  it("has no axe violations on any screen", async () => {
    const { container } = render(<Walkthrough story={story} />);
    await expectNoAxeViolations(container);
    fireEvent.click(screen.getByRole("button", { name: "About 60" }));
    for (let i = 2; i <= 5; i++) {
      await expectNoAxeViolations(container);
      if (i < 5) next();
    }
  });
});
