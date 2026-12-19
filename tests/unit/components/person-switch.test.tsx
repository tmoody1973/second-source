// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createLibrary, Renderer } from "@openuidev/react-lang";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PersonSwitch } from "@/components/controls/PersonSwitch";
import { PersonSwitchSpec } from "@/lib/openui/persons";
import { expectNoAxeViolations } from "./evidence/helpers";

afterEach(cleanup);

describe("PersonSwitch", () => {
  it("lists only the people built so far: Everyone, Reporter, Broadcast (Task 31: the other three are hidden until built)", () => {
    render(<PersonSwitch selected="reporter" onSelect={() => {}} />);
    expect(screen.getAllByRole("radio").map((r) => r.closest("label")?.textContent)).toEqual(["Everyone", "Reporter", "Broadcast"]);
    expect(screen.queryByText("Not built yet")).toBeNull();
  });

  it("the top bar's select lists the same three, Everyone first", () => {
    render(<PersonSwitch variant="select" selected="everyone" onSelect={() => {}} />);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Everyone", "Reporter", "Broadcast"]);
    expect((screen.getByRole("combobox", { name: "Viewing as" }) as HTMLSelectElement).value).toBe("everyone");
  });

  it("choosing Broadcast calls onSelect with 'broadcast'", () => {
    const onSelect = vi.fn();
    render(<PersonSwitch selected="reporter" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("radio", { name: /^Broadcast/ }));
    expect(onSelect).toHaveBeenCalledWith("broadcast");
  });

  it("sets $person when rendered from OpenUI", () => {
    const lib = createLibrary({ components: [PersonSwitchSpec], root: "PersonSwitch" });
    render(<Renderer response={`$person = "reporter"\nroot = PersonSwitch($person)`} library={lib} />);
    fireEvent.click(screen.getByRole("radio", { name: /^Broadcast/ }));
    expect((screen.getByRole("radio", { name: /^Broadcast/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("radio", { name: /^Reporter/ }) as HTMLInputElement).checked).toBe(false);
  });

  it("has no axe violations", async () => {
    const { container } = render(<PersonSwitch selected="reporter" onSelect={() => {}} />);
    await expectNoAxeViolations(container);
  });
});
