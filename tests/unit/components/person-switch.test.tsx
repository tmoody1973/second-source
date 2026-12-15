// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createLibrary, Renderer } from "@openuidev/react-lang";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PersonSwitch } from "@/components/controls/PersonSwitch";
import { PersonSwitchSpec } from "@/lib/openui/persons";
import { expectNoAxeViolations } from "./evidence/helpers";

afterEach(cleanup);

describe("PersonSwitch", () => {
  it("lists five radio inputs labelled Reporter, Student, Advocacy, Company, Broadcast", () => {
    render(<PersonSwitch selected="reporter" onSelect={() => {}} />);
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(5);
    for (const name of ["Reporter", "Student", "Advocacy", "Company", "Broadcast"]) expect(screen.getByRole("radio", { name: new RegExp(`^${name}`) })).toBeTruthy();
  });

  it("disables the three not built, with the words 'Not built yet' visible", () => {
    render(<PersonSwitch selected="reporter" onSelect={() => {}} />);
    for (const name of ["Student", "Advocacy", "Company"]) expect((screen.getByRole("radio", { name: new RegExp(`^${name}`) }) as HTMLInputElement).disabled).toBe(true);
    for (const name of ["Reporter", "Broadcast"]) expect((screen.getByRole("radio", { name: new RegExp(`^${name}`) }) as HTMLInputElement).disabled).toBe(false);
    expect(screen.getAllByText("Not built yet")).toHaveLength(3);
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
