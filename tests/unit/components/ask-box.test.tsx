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
