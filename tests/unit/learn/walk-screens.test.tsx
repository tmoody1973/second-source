// @vitest-environment jsdom
// Task 32b: the same five screens drawn from a built story, one missing piece at a time, and opened over a map (onClose).
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Walkthrough } from "@/components/learn/Walkthrough";
import { walkStory, type WalkInput } from "@/lib/learn/walk";
import { expectNoAxeViolations } from "../components/evidence/helpers";
import { base, ROWS, row, THORN } from "./walk-fixtures";

afterEach(cleanup);
const heading = () => screen.getByRole("heading", { level: 2 });
const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));
const map = () => screen.getByRole("figure", { name: /^Map/ });
const boxes = () => [...map().querySelectorAll("[data-box]")].map((b) => b.getAttribute("data-box"));

function open(over: Partial<WalkInput>, step: number, onClose?: () => void) {
  const story = walkStory(base(over));
  render(<Walkthrough story={story} onClose={onClose} />);
  if (step > 1) fireEvent.click(screen.getAllByRole("button", { name: /^About / })[0]!);
  for (let i = 2; i < step; i++) next();
  return story;
}

describe("no bill on the map", () => {
  it("asks about the forms, draws no bill box and no bill line, and says why", () => {
    open({ bill: null }, 1);
    expect(heading().textContent).toBe("Your question: “Who lobbied on the NO FAKES Act (S. 1367)?”");
    expect(screen.getByText(/No bill is on this map/)).toBeTruthy();
    expect(boxes()).toEqual(["client", "client", "client"]);
    expect(within(map()).queryAllByRole("link")).toEqual([]); // no line, so no square
  });
});

describe("in-house filer", () => {
  it("says the organization files its own forms, with no firm box, and what it spent", () => {
    open({ rows: [ROWS[2]!] }, 3);
    expect(heading().textContent).toBe("Some file their own forms");
    expect(boxes()).toEqual(["bill", "client"]);
    expect(within(map()).getByText("Files its own forms")).toBeTruthy();
    next();
    expect(heading().textContent).toBe("$4,000,000 spent on lobbying");
  });
});

describe("no amount", () => {
  it("says the form gives none and still links it", () => {
    const story = open({ rows: [row({ n: 5, firm: THORN, client: [192569, "ASCAP"], usd: null })] }, 4);
    expect(heading().textContent).toBe("No dollar amount");
    expect(within(map()).getByText("No dollar amount on this form")).toBeTruthy();
    expect(screen.getByRole("link", { name: /See the government form/ }).getAttribute("href")).toBe(story.thread!.url);
  });
});

describe("a single filer", () => {
  it("counts one organization, in the singular, with no '+ more' line", () => {
    open({ rows: [ROWS[0]!] }, 2);
    expect(heading().textContent).toBe("1 organization");
    expect(within(map()).queryByText(/more name/)).toBeNull();
  });
});

describe("no records", () => {
  it("shows one screen that says so, with no steps and no map", async () => {
    const { container } = render(<Walkthrough story={walkStory(base({ rows: [] }))} onClose={() => {}} />);
    expect(heading().textContent).toBe("S. 1367: NO FAKES Act of 2025");
    expect(screen.getByText(/^No records found\./)).toBeTruthy();
    expect(screen.queryByRole("figure")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Steps" })).toBeNull();
    await expectNoAxeViolations(container);
  });
});

describe("opened over a map", () => {
  it("goes back to the map from the header and the last screen, never to the search page", () => {
    const onClose = vi.fn();
    open({}, 5, onClose);
    expect(screen.queryByRole("link", { name: "Back to search" })).toBeNull();
    for (const b of screen.getAllByRole("button", { name: "Back to the map" })) fireEvent.click(b);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
  it("has no axe violations on any screen", async () => {
    const { container } = render(<Walkthrough story={walkStory(base({ bill: null }))} onClose={() => {}} />);
    await expectNoAxeViolations(container);
    fireEvent.click(screen.getAllByRole("button", { name: /^About / })[1]!);
    for (let i = 2; i <= 5; i++) {
      await expectNoAxeViolations(container);
      if (i < 5) next();
    }
  });
});
