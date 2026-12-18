// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AskBox, ASK_LIMIT } from "@/components/controls/AskBox";
import { expectNoAxeViolations } from "./evidence/helpers";

afterEach(cleanup);

describe("AskBox", () => {
  it("is a labelled input and a Submit button", () => {
    render(<AskBox onSubmit={() => {}} />);
    expect(screen.getByLabelText("Ask or enter a name")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Submit" })).toBeTruthy();
  });

  // Job C (2026-12-17): clicking into a box that held the last question and typing gave "Who Who lobbied on H.R. 4346 ...?lobbied
  // on H.R. 10227?". Coming into the box, by Tab or by click, selects what is in it, so typing replaces it.
  it("tabbing or clicking into the box selects its text, so typing replaces the last question", () => {
    render(<AskBox onSubmit={() => {}} initial="Who lobbied on H.R. 4346 of the 117th Congress?" />);
    const box = screen.getByLabelText("Ask or enter a name") as HTMLInputElement;
    // Tab: focus alone selects it all.
    box.focus();
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, box.value.length]);
    box.blur();
    // Click: the mouseup that follows the focusing mousedown would put the caret down; it is held back once.
    fireEvent.mouseDown(box);
    box.focus();
    expect(fireEvent.mouseUp(box)).toBe(false);
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, box.value.length]);
    // A second click in a focused box places the caret as usual, so the question can still be edited in place.
    fireEvent.mouseDown(box);
    expect(fireEvent.mouseUp(box)).toBe(true);
  });

  // Task 30b (j): a paste still gave "Who Who lobbied ... lobbied on H.R. 10227?": a right-click, a second click or Cmd+V
  // after Enter can leave the caret inside the last question, whatever the selection was. A paste into the box while it still
  // holds the last question, untouched, replaces all of it.
  it("a paste into the untouched last question replaces it, wherever the caret is", () => {
    const onSubmit = vi.fn();
    render(<AskBox onSubmit={onSubmit} initial="Who lobbied on H.R. 10227?" />);
    const box = screen.getByLabelText("Ask or enter a name") as HTMLInputElement;
    box.focus();
    box.setSelectionRange(4, 4); // the caret after "Who "
    const paste = (text: string) => fireEvent.paste(box, { clipboardData: { getData: (t: string) => (t === "text/plain" ? text : "") } });
    expect(paste("Who lobbied on S. 1367?")).toBe(false);
    expect(box.value).toBe("Who lobbied on S. 1367?");
    // Once the box has been changed, a paste goes where the caret is, as usual.
    expect(paste(" More")).toBe(true);
    // Asked again: the asked question is the last question, and the next paste replaces it.
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(onSubmit).toHaveBeenCalledWith("Who lobbied on S. 1367?");
    expect(paste("Who lobbied on H.R. 4346?")).toBe(false);
    expect(box.value).toBe("Who lobbied on H.R. 4346?");
  });

  it("an empty box takes a paste as usual", () => {
    render(<AskBox onSubmit={() => {}} />);
    const box = screen.getByLabelText("Ask or enter a name");
    expect(fireEvent.paste(box, { clipboardData: { getData: () => "S. 1367" } })).toBe(true);
  });

  it("keeps its label and stays free of axe violations with the selection behaviour", async () => {
    const { container } = render(<AskBox onSubmit={() => {}} initial="S. 1367" />);
    (screen.getByRole("textbox", { name: "Ask or enter a name" }) as HTMLInputElement).focus();
    await expectNoAxeViolations(container);
  });

  it("submits what was typed", () => {
    const onSubmit = vi.fn();
    render(<AskBox onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText("Ask or enter a name"), { target: { value: "S. 1367" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(onSubmit).toHaveBeenCalledWith("S. 1367");
  });

  it("accepts exactly 6,000 characters", () => {
    const onSubmit = vi.fn();
    render(<AskBox onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText("Ask or enter a name"), { target: { value: "a".repeat(ASK_LIMIT) } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("over 6,000 characters says the limit and the length, and disables Submit", () => {
    const onSubmit = vi.fn();
    render(<AskBox onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText("Ask or enter a name"), { target: { value: "a".repeat(ASK_LIMIT + 5) } });
    expect(screen.getByRole("alert").textContent).toMatch(/6,000/);
    expect(screen.getByRole("alert").textContent).toMatch(/6,005/);
    const button = screen.getByRole("button", { name: "Submit" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("has no axe violations", async () => {
    const { container } = render(<AskBox onSubmit={() => {}} />);
    await expectNoAxeViolations(container);
  });
});
