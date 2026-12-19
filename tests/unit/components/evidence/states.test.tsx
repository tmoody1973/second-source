// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CouldNotCheck } from "@/components/evidence/CouldNotCheck";
import { NoRecords } from "@/components/evidence/NoRecords";
import { expectNoAxeViolations, renderWith } from "./helpers";

afterEach(cleanup);

describe("NoRecords and CouldNotCheck", () => {
  it("say different things and never each other's words", () => {
    const a = renderWith(<NoRecords subject="FANUC AMERICA CORPORATION" source="lda.gov" />);
    const none = a.container.textContent ?? "";
    cleanup();
    const b = renderWith(<CouldNotCheck source="lda.gov" />);
    const could = b.container.textContent ?? "";
    expect(none).toContain("No records found");
    expect(none).toContain("lda.gov");
    expect(none).not.toMatch(/could not check|retry/i);
    expect(could).toContain("Could not check");
    expect(could).toContain("lda.gov didn't answer.");
    expect(could).not.toMatch(/no records found/i);
    expect(none).not.toBe(could);
  });

  it("CouldNotCheck has a Retry button that asks the workspace to retry that source", () => {
    const onRetry = vi.fn();
    renderWith(<CouldNotCheck source="OpenFEC" />, {}, onRetry);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledWith("OpenFEC");
  });

  // T30a: plain words per source, as the brief has it: "The Senate's lobbying database didn't answer. Try again."
  it("name the app's own sources in plain words", () => {
    const a = renderWith(<CouldNotCheck source="lda" />);
    expect(a.container.textContent).toContain("The Senate's lobbying database (lda.gov) didn't answer.");
    cleanup();
    const b = renderWith(<NoRecords subject="PATH ROBOTICS" source="fec" />);
    expect(b.container.textContent).toContain("for PATH ROBOTICS in the FEC's campaign finance records (fec.gov).");
  });

  it("CouldNotCheck says when the source asked for a wait", () => {
    renderWith(<CouldNotCheck source="OpenFEC" retryAfterSec={30} />);
    expect(screen.getByText(/30 seconds/)).toBeTruthy();
  });

  it("NoRecords has no button: there is nothing to retry and nothing is drawn", () => {
    renderWith(<NoRecords subject="PATH ROBOTICS" source="OpenFEC" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("pass axe", async () => {
    const a = renderWith(<NoRecords subject="PATH ROBOTICS" source="OpenFEC" />);
    await expectNoAxeViolations(a.container);
    cleanup();
    const b = renderWith(<CouldNotCheck source="OpenFEC" retryAfterSec={30} />);
    await expectNoAxeViolations(b.container);
  });
});
